import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import ts from 'typescript';

// Compile only the modules under test in memory; no extra test runner or generated files.
function loadTs(file, mocks = {}) {
  const filename = path.resolve(file);
  const nativeRequire = createRequire(filename);
  const loadedModule = { exports: {} };
  const localRequire = (name) => {
    if (Object.hasOwn(mocks, name)) return mocks[name];
    // Existing behavior tests isolate scoring; 3B integration tests exercise the real adapter.
    if (name === '@/lib/jobs/with-personalized-match') return { withPersonalizedMatch: async jobs => jobs };
    if (name.startsWith('@/')) return loadTs(existsSync(name.slice(2) + '.ts') ? name.slice(2) + '.ts' : name.slice(2) + '/index.ts', mocks);
    if (name.startsWith('.')) return loadTs(path.resolve(path.dirname(filename), name) + '.ts', mocks);
    return nativeRequire(name);
  };
  const { outputText } = ts.transpileModule(readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX },
  });
  new Function('require', 'module', 'exports', outputText)(localRequire, loadedModule, loadedModule.exports);
  return loadedModule.exports;
}



const OWNER = '11111111-1111-4111-8111-111111111111';
const oldPath = OWNER + '/old.pdf';
function resumeBackend(options = {}) {
  const profile = { id: OWNER, resume_storage_path: oldPath };
  const objects = new Set([oldPath]), uploads = [], removals = [], signs = [], writes = [];
  const db = {
    from(table) {
      assert.equal(table, 'profiles');
      const filters = [];
      let patch;
      return {
        select() { return this; },
        eq(key, value) { filters.push([key, value]); return this; },
        is(key, value) { filters.push([key, value]); return this; },
        update(value) { patch = value; return this; },
        async maybeSingle() {
          assert.ok(filters.some(([key, value]) => key === 'id' && value === OWNER));
          if (!patch) return options.readError ? { data: null, error: { message: 'secret' } }
            : { data: options.missing ? null : { ...profile }, error: null };
          writes.push({ patch, filters });
          await options.beforeUpdate?.(profile, patch);
          if (options.zeroRows) return { data: null, error: null };
          if (options.updateError && !options.commitThenError) return { data: null, error: { message: 'secret' } };
          if (!filters.every(([key, value]) => profile[key] === value)) return { data: null, error: null };
          Object.assign(profile, patch);
          if (options.commitThenError) return { data: null, error: { message: 'secret lost response' } };
          return { data: { id: OWNER }, error: null };
        },
      };
    },
    storage: { from(bucket) {
      assert.equal(bucket, 'resumes');
      return {
        async upload(path, bytes, config) {
          uploads.push({ path, bytes, config });
          if (options.uploadError) return { error: { message: 'secret storage error' } };
          objects.add(path);
          await options.afterUpload?.();
          return { error: null };
        },
        async remove(paths) {
          removals.push(...paths);
          if (options.cleanupThrows) throw Error('secret cleanup failure');
          if (options.cleanupError) return { error: { message: 'secret cleanup failure' } };
          paths.forEach(path => objects.delete(path));
          return { error: null };
        },
        async createSignedUrl(...args) { signs.push(args); return { data: { signedUrl: 'signed-download' }, error: null }; },
      };
    } },
  };
  const actions = loadTs('app/actions/resume.ts', {
    '@/lib/auth/claims': { getClaims: async () => options.unauthenticated ? null : { sub: OWNER } },
    '@/lib/supabase/server': { createClient: async () => db },
    'next/cache': { revalidatePath() {} },
  });
  return { ...actions, profile, objects, uploads, removals, signs, writes };
}
function resumeForm(bytes = '%PDF-1.7 test', name = 'resume.pdf', type = 'application/pdf') {
  const form = new FormData();
  form.set('resume', new File([bytes], name, { type }));
  form.set('user_id', 'victim');
  return form;
}
test('resume upload validates bytes and canonical MIME, scopes path, replaces only after confirmed write', async () => {
  const b = resumeBackend();
  assert.equal((await b.uploadResume(resumeForm(undefined, undefined, 'text/html'))).success, true);
  assert.equal(b.uploads[0].config.contentType, 'application/pdf');
  assert.equal(b.uploads[0].config.upsert, false);
  assert.ok(b.uploads[0].path.startsWith(OWNER + '/'));
  assert.equal(b.profile.resume_storage_path, b.uploads[0].path);
  assert.deepEqual(b.removals, [oldPath]);
  assert.ok(b.writes[0].filters.some(([k,v]) => k === 'resume_storage_path' && v === oldPath));
});
for (const [label, form] of [
  ['forged string', () => { const f = new FormData(); f.set('resume','fake'); return f; }],
  ['empty', () => resumeForm('')],
  ['oversized', () => resumeForm(new Uint8Array(10 * 1024 * 1024 + 1))],
  ['wrong signature', () => resumeForm('html')],
  ['incomplete PDF signature', () => resumeForm('%PDFfake')],
  ['wrong extension', () => resumeForm('%PDF-1.7', 'resume.html')],
  ['invalid DOCX', () => resumeForm('PK\x03\x04junk','resume.docx')],
]) test('reject resume ' + label + ' before Storage', async () => {
  const b = resumeBackend();
  assert.equal((await b.uploadResume(form())).success, false);
  assert.equal(b.uploads.length, 0);
  assert.equal(b.profile.resume_storage_path, oldPath);
});
test('DOC and actual DOCX signatures pass; ZIP without Word document fails', async () => {
  const JSZip = (await import('jszip')).default;
  const zip = new JSZip(); zip.file('word/document.xml','<document/>');
  assert.equal((await resumeBackend().uploadResume(resumeForm(await zip.generateAsync({type:'nodebuffer'}),'cv.docx'))).success,true);
  const other = new JSZip(); other.file('hello.txt','hello');
  assert.equal((await resumeBackend().uploadResume(resumeForm(await other.generateAsync({type:'nodebuffer'}),'cv.docx'))).success,false);
  assert.equal((await resumeBackend().uploadResume(resumeForm(Buffer.from([0xD0,0xCF,0x11,0xE0,0xA1,0xB1,0x1A,0xE1]),'cv.doc'))).success,true);
});
test('unauthenticated and missing profile uploads do not store files', async () => {
  for (const options of [{unauthenticated:true},{missing:true},{readError:true}]) {
    const b=resumeBackend(options), result=await b.uploadResume(resumeForm());
    assert.equal(result.success,false); assert.equal(b.uploads.length,0); assert.doesNotMatch(result.error,/secret/);
  }
});
test('zero-row replacement cleans only unused upload and reports conflict', async () => {
  const b=resumeBackend({zeroRows:true});
  const result=await b.uploadResume(resumeForm());
  assert.equal(result.success,false); assert.match(result.error,/changed/);
  assert.equal(b.profile.resume_storage_path,oldPath);
  assert.deepEqual(b.removals,[b.uploads[0].path]); assert.ok(b.objects.has(oldPath));
});
test('concurrent replacements preserve the winner and clean the losing upload', async () => {
  let count=0, release; const barrier=new Promise(resolve=>{release=resolve;});
  const b=resumeBackend({afterUpload:async()=>{if(++count===2) release(); await barrier;}});
  const results=await Promise.all([b.uploadResume(resumeForm()),b.uploadResume(resumeForm())]);
  assert.equal(results.filter(r=>r.success).length,1);
  assert.ok(b.objects.has(b.profile.resume_storage_path));
  assert.equal(b.objects.size,1);
});
test('stale remove never clears or deletes a concurrently replaced resume', async () => {
  const replacement=OWNER+'/new.pdf';
  const b=resumeBackend({beforeUpdate(profile){profile.resume_storage_path=replacement;}});
  const result=await b.removeResume();
  assert.equal(result.success,false); assert.equal(b.profile.resume_storage_path,replacement);
  assert.deepEqual(b.removals,[]);
});
test('ambiguous update response never deletes a potentially active upload', async () => {
  const b=resumeBackend({commitThenError:true});
  const result=await b.uploadResume(resumeForm());
  assert.equal(result.success,false); assert.match(result.error,/confirm/); assert.doesNotMatch(result.error,/secret/);
  assert.ok(b.objects.has(b.profile.resume_storage_path)); assert.deepEqual(b.removals,[]);
});
for(const options of [{cleanupError:true},{cleanupThrows:true}]) test('cleanup failure remains a truthful warning '+JSON.stringify(options), async () => {
  const upload=resumeBackend(options), removed=resumeBackend(options), conflict=resumeBackend({...options,zeroRows:true});
  const result=await upload.uploadResume(resumeForm());
  assert.equal(result.success,true); assert.match(result.message,/could not be deleted/);
  assert.ok(upload.objects.has(upload.profile.resume_storage_path));
  const removal=await removed.removeResume(); assert.equal(removal.success,true); assert.match(removal.warning,/could not be deleted/);
  assert.equal(removed.profile.resume_storage_path,null);
  const failed=await conflict.uploadResume(resumeForm()); assert.equal(failed.success,false); assert.match(failed.error,/could not be deleted/);
});
test('remove zero-row and failed writes never delete current object', async () => {
  for(const options of [{zeroRows:true},{updateError:true},{commitThenError:true}]){
    const b=resumeBackend(options); assert.equal((await b.removeResume()).success,false); assert.deepEqual(b.removals,[]);
  }
});
test('resume URLs are owner scoped, download-only, 15 minutes, and never written to profile', async () => {
  const b=resumeBackend(); assert.equal((await b.getSignedResumeUrl()).url,'signed-download');
  assert.deepEqual(b.signs,[[oldPath,900,{download:true}]]); assert.equal(b.writes.length,0);
  for(const bad of ['victim/file.pdf',OWNER+'/../victim/file.pdf']){
    b.profile.resume_storage_path=bad;
    assert.equal((await b.getSignedResumeUrl()).success,false);
    assert.equal((await b.removeResume()).success,false);
    assert.equal((await b.uploadResume(resumeForm())).success,false);
  }
  assert.equal(b.signs.length,1); assert.equal(b.uploads.length,0); assert.equal(b.removals.length,0);
});
test('sign-out calls Supabase local session removal before redirect, and sanitizes failures', async () => {
  for(const mode of ['ok','error','throw']){
    let signedOut=false;
    const action=loadTs('lib/actions/auth.ts',{
      '@/lib/supabase/server':{createClient:async()=>({auth:{signOut:async options=>{
        assert.deepEqual(options,{scope:'local'});
        if(mode==='throw')throw Error('secret');
        signedOut=true; return {error:mode==='error'?{message:'secret'}:null};
      }}})},
      'next/navigation':{redirect:destination=>{assert.ok(signedOut);assert.equal(destination,'/login');throw Error('REDIRECT');}},
    });
    if(mode==='ok') await assert.rejects(action.signOut(),/REDIRECT/);
    else assert.doesNotMatch((await action.signOut()).error,/secret/);
  }
});
test('nullable job metadata stays unknown and zero salaries remain visible', () => {
  const {mapDbToJob}=loadTs('lib/supabase/discover.ts',{
    '@/lib/auth/claims':{},'@/lib/supabase/server':{},
  });
  for(const value of [null,undefined,'invalid']){
    const job=mapDbToJob({id:'job',title:'Engineer',company:'Acme',job_type:value,work_mode:value,experience_level:value,created_at:'2026-01-01'});
    assert.equal(job.jobType,null);assert.equal(job.workMode,null);assert.equal(job.experienceLevel,null);assert.equal(job.postedAt,null);
  }
  const {formatSalaryRange}=loadTs('lib/utils.ts');
  assert.match(formatSalaryRange(0,100),/\$0/);assert.match(formatSalaryRange(undefined,0),/\$0/);
  const {JobCard}=loadTs('components/ui/job-card.tsx', {'./company-avatar':{CompanyAvatar:'avatar'},'./badge':{Badge:'badge'},'./card':{Card:'card',CardContent:'content'}});
  const tree=JobCard({id:'a',title:'Engineer',company:'Acme',jobType:null,workMode:null,experienceLevel:null,postedAt:null,salaryMin:0});
  const text=JSON.stringify(tree);
  assert.match(text,/Work mode unknown/);assert.match(text,/Job type unknown/);assert.match(text,/Posted date unknown/);assert.match(text,/\$0/);
});
test('profile malformed preferences and salary values fail safely before writes', async () => {
  const action=loadTs('app/actions/profile.ts',{
    '@/lib/auth/claims':{getClaims:async()=>({sub:OWNER})},
    '@/lib/supabase/server':{createClient:async()=>{throw Error('should not reach database');}},
    'next/cache':{revalidatePath(){}},
  });
  for(const [key,value] of [['preferredLocations','{'],['preferredJobTypes','["admin"]'],['preferredLocations','null'],['desiredSalaryMin','NaN'],['desiredSalaryMax','-1']]){
    const form=new FormData();form.set('fullName','Name');form.set(key,value);
    const result=await action.saveProfile(form);assert.ok(result.error);assert.doesNotMatch(result.error,/database|SyntaxError/);
  }
});

test('application creation enforces the same notes limit as editing', async () => {
  let inserts=0;
  const {createApplicationAction}=loadTs('lib/actions/applications.ts',{
    '@/lib/auth/claims':{getClaims:async()=>({sub:OWNER})},
    '@/lib/supabase/server':{createClient:async()=>({from:()=>({
      select(){return this;},eq(){return this;},single:async()=>({data:{id:'job'},error:null}),
      insert:async()=>{inserts++;return {error:null};},
    })})},'next/cache':{revalidatePath(){}},
  });
  const form={jobId:'job',status:'applied',appliedAt:null,notes:'x'.repeat(10001)};
  assert.match((await createApplicationAction(form)).error,/10,000/);
  assert.equal(inserts,0);
  assert.equal((await createApplicationAction({...form,notes:'x'.repeat(10000)})).success,true);
  assert.equal(inserts,1);
});
test('Save/Pass rejects invalid action before any database call', async () => {
  const {saveJobAction}=loadTs('lib/actions/discover.ts',{
    '@/lib/auth/claims':{getClaims:async()=>({sub:OWNER})},
    '@/lib/supabase/server':{createClient:async()=>{throw Error('database must not be called');}},
  });
  assert.match((await saveJobAction('job','admin')).error,/Invalid/);
});
test('app layout redirects unauthenticated requests before profile or stats reads', async () => {
  const Layout=loadTs('app/(app)/layout.tsx',{
    '@/lib/auth/claims':{getClaims:async()=>null},
    '@/lib/supabase/profile':{getCurrentUserProfile:()=>{throw Error('private read');}},
    '@/lib/supabase/user-stats':{getUserStats:()=>{throw Error('private read');}},
    '@/components/layout/sidebar':{SidebarNav:'sidebar'},
    'next/navigation':{redirect:path=>{assert.equal(path,'/login');throw Error('REDIRECT');}},
  }).default;
  await assert.rejects(Layout({children:null}),/REDIRECT/);
});
function nodes(tree){
  if(Array.isArray(tree))return tree.flatMap(nodes);
  if(!tree?.props)return [];
  return [tree,...nodes(tree.props.children)];
}
for(const page of ['saved','skipped']) test(page+' restores optimistically hidden card on thrown request',async()=>{
  let index=0;const slots=[],tasks=[];
  const hooks={
    useState(initial){const i=index++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return [slots[i],value=>{slots[i]=typeof value==='function'?value(slots[i]):value;}];},
    useMemo:fn=>fn(),useCallback:fn=>fn,useTransition:()=>[false,fn=>tasks.push(Promise.resolve(fn()))],
  };
  const Client=loadTs('app/(app)/'+page+'/'+page+'-client.tsx',{
    'next/navigation': { useRouter: () => ({ push() {}, refresh() {} }) },
    react:hooks,'@/components/ui/company-avatar':{CompanyAvatar:'avatar'},
    '@/components/ui/job-card':{JobCard:'job-card'},'@/components/ui/badge':{Badge:'badge'},
    '@/components/ui/button':{Button:'button'},
    '@/lib/actions/discover':{
      unsaveJobAction:async()=>{throw Error('private network detail');},
      undoPassAction:async()=>{throw Error('private network detail');},
    },
  }).default;
  const render=()=>{index=0;return Client({initialError:null,state:{page:1,sort:'dateSaved',direction:'desc'},count:1,totalPages:1,initialJobs:[{
    id:'job',title:'Engineer',company:'Acme',jobType:null,workMode:null,experienceLevel:null,savedAt:'2026-01-01',passedAt:'2026-01-01',
  }]});};
  const tree=render();
  const button=nodes(tree).find(n=>n.type==='button' && (n.props.title==='Unsave' || JSON.stringify(n.props.children).includes('Restore')));
  assert.ok(button,'mutation button exists');
  button.props.onClick();await Promise.all(tasks);
  const after=JSON.stringify(render());
  assert.match(after,/Engineer/);assert.match(after,/Unable to confirm/);assert.doesNotMatch(after,/private network detail/);
});
