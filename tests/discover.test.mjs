import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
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
    if (name.startsWith('@/')) return loadTs(name.slice(2) + '.ts', mocks);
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


const { parseDiscoverParams: parse, serializeDiscoverFilters: serialize, discoverHref } = loadTs('lib/jobs/discover-params.ts');

test('Discover URL defaults, roundtrip and ownership/source/search parameters', () => {
  assert.equal(discoverHref(parse({})), '/discover');
  const state = parse({ location: ' New York ', workMode: 'remote,hybrid', salaryMin: '0', postedWithin: '7d',
    user_id: 'victim', source: 'private', q: 'ignored', company: 'ignored', page: '4' });
  assert.deepEqual(parse(Object.fromEntries(new URLSearchParams(serialize(state)))), state);
  assert.equal(Object.keys(state).length, 7);
  assert.doesNotMatch(serialize(state), /victim|private|ignored|page/);
});
for (const [key, valid] of [['workMode', 'remote,hybrid,onsite'], ['jobType', 'full_time,part_time,contract,internship'], ['experience', 'entry,mid,senior,lead']]) {
  test('Discover allowlist: ' + key, () => {
    assert.deepEqual(parse({ [key]: valid + ',evil' })[key], valid.split(','));
    assert.deepEqual(parse({ [key]: 'x).or(user_id.eq.victim)' })[key], []);
  });
}
for (const raw of ['-1', '1.5', '1e3', '2147483648', 'oops', ['1','2']]) {
  test('Discover invalid salaries: ' + JSON.stringify(raw), () => {
    assert.equal(parse({salaryMin:raw,salaryMax:raw}).salaryMin, undefined);
    assert.equal(parse({salaryMin:raw,salaryMax:raw}).salaryMax, undefined);
  });
}
function backend(rows = [], claims = {sub:'owner'}, error = null) {
  const calls = [];
  let visible = rows.filter(row => !row.created_by_user_id || row.created_by_user_id === claims?.sub);
  const query = {};
  for (const method of ['select','eq','is','filter','in','gte','lte','order','limit']) query[method] = (...args) => {
    calls.push([method,...args]);
    const [field,value] = args;
    if (method === 'is') visible = visible.filter(row => !row.actions?.includes(claims.sub));
    if (method === 'in') visible = visible.filter(row => value.includes(row[field]));
    if (method === 'filter') visible = visible.filter(row => new RegExp(args[2], 'i').test(row[field] ?? ''));
    if (method === 'gte' || method === 'lte') visible = visible.filter(row => row[field] != null && (method === 'gte' ? row[field] >= value : row[field] <= value));
    if (method === 'limit') visible = visible.slice(0,value);
    return query;
  };
  query.then = (resolve,reject) => Promise.resolve({data:visible,error}).then(resolve,reject);
  const { getDiscoverJobs } = loadTs('lib/supabase/discover.ts', {
    '@/lib/auth/claims': { getClaims: async () => claims },
    '@/lib/supabase/server': { createClient: async () => ({from: name => {assert.equal(name,'jobs');return query;}}) },
  });
  return {getDiscoverJobs,calls};
}
const row = (id, extra = {}) => ({id,title:'Engineer',company:'Private Co',location:'New York (100%_)',
  work_mode:'remote', job_type:'contract',experience_level:'mid',salary_min:0,salary_max:100,
  posted_at:new Date(Date.now()-3600000).toISOString(),...extra});
test('server criteria and current-user anti-join precede feed limit, including matches after 50 nonmatches', async () => {
  const b = backend([...Array.from({length:60},(_,i)=>row('bad'+i,{work_mode:'onsite'})),
    row('saved',{actions:['owner']}),row('passed',{actions:['owner']}),row('private',{created_by_user_id:'victim'}),
    row('match',{actions:['other']})]);
  const result = await b.getDiscoverJobs({workMode:'remote',jobType:'contract',experience:'mid',location:'(100%_)',salaryMin:'0',salaryMax:'100',postedWithin:'24h',user_id:'victim',source:'anything'});
  assert.deepEqual(result.jobs.map(j=>j.id), ['match']);
  assert.deepEqual(b.calls.find(c=>c[0]==='eq'), ['eq','discover_actions.user_id','owner']);
  assert.equal(b.calls.at(-1)[0],'limit');
  assert.equal(b.calls.at(-1)[1],50);
  assert.equal(b.calls.filter(c=>c[0]==='in').length,3);
  assert.deepEqual(b.calls.filter(c=>c[0]==='order').map(c=>c[1]),['created_at','id']);
});
test('salary bounds require known relevant bounds; zero remains active', async () => {
  const rows = [row('known'),row('unknownMin',{salary_min:null}),row('unknownMax',{salary_max:null}),row('high',{salary_max:101})];
  assert.deepEqual((await backend(rows).getDiscoverJobs({salaryMin:'0',salaryMax:'100'})).jobs.map(j=>j.id),['known']);
  assert.equal((await backend(rows).getDiscoverJobs({})).jobs.length,4);
});
for (const postedWithin of ['24h','7d','30d']) test('posted_at null/future/old exclusion for '+postedWithin, async () => {
  const rows=[row('recent'),row('unknown',{posted_at:null}),row('future',{posted_at:new Date(Date.now()+86400000).toISOString()}),row('old',{posted_at:'2000-01-01T00:00:00Z'})];
  const b=backend(rows);
  assert.deepEqual((await b.getDiscoverJobs({postedWithin})).jobs.map(j=>j.id),['recent']);
  assert.ok(b.calls.filter(c=>['gte','lte'].includes(c[0])).every(c=>c[1]==='posted_at'));
  assert.equal((await backend(rows).getDiscoverJobs({})).jobs.length,4);
});
test('invalid date/enums/salaries add no predicates and DB failures are sanitized', async () => {
  const b=backend([row('a')]);
  await b.getDiscoverJobs({postedWithin:'yesterday',salaryMin:'bad',workMode:'admin'});
  assert.ok(!b.calls.some(c=>['gte','lte','in'].includes(c[0])));
  const failed=await backend([], {sub:'owner'}, {message:'private database detail'}).getDiscoverJobs({});
  assert.doesNotMatch(failed.error,/private database/);
  const unauth=backend([],null);
  assert.equal((await unauth.getDiscoverJobs({user_id:'owner'})).jobs.length,0);
  assert.equal(unauth.calls.length,0);
});
function nodes(tree) {
  if(Array.isArray(tree)) return tree.flatMap(nodes);
  if(!tree?.props) return [];
  return [tree,...nodes(tree.props.children)];
}
function hooks() {
  let index=0; const slots=[]; const tasks=[]; const effects=[];
  return {
    reset(){index=0;},
    useState(initial){const i=index++;if(!(i in slots)) slots[i]=typeof initial==='function'?initial():initial;return [slots[i],v=>{slots[i]=typeof v==='function'?v(slots[i]):v;}];},
    useRef(initial){const i=index++;return slots[i]??=( {current:initial});},
    useCallback(fn){return fn;},
    useEffect(fn){effects.push(fn);},
    useTransition(){return [false,fn=>{tasks.push(Promise.resolve(fn()));}];},
    async flush(){await Promise.all(tasks.splice(0));},
    effects,
  };
}
const uiMocks = {'@/components/ui/personalized-match-badge':{PersonalizedMatchBadge:'match-badge'},'next/link':'a','lucide-react':{},'@/components/ui/job-card':{JobCard:'job-card'},
  '@/components/ui/company-avatar':{CompanyAvatar:'avatar'},'@/components/ui/button':{Button:'button'},'@/components/ui/badge':{Badge:'badge'}};
function feedHarness(action = async()=>({success:true})) {
  const h=hooks(), calls=[];
  const Client=loadTs('app/(app)/discover/discover-client.tsx', {...uiMocks,react:h,
    'next/navigation':{useRouter:()=>({push(){},refresh(){}})},
    '@/lib/actions/discover':{saveJobAction:(...args)=>{calls.push(args);return action(...args);}}}).default;
  const props={initialJobs:[{id:'a',company:'A'},{id:'b',company:'B'}],initialActionedIds:[],initialSavedCount:0,initialError:null};
  return {h,calls,props,render(){h.reset();return Client(props);}};
}
test('filter URL changes key the feed, same criteria retain it, Back restores corresponding key', () => {
  const h=hooks();
  const Feed=loadTs('app/(app)/discover/discover-feed.tsx',{react:h,'next/navigation':{useRouter:()=>({push(){}})},'next/link':'a','./discover-client':'feed'}).default;
  const render=filters=>{h.reset();return nodes(Feed({filters})).find(n=>n.type==='feed');};
  const a=render(parse({workMode:'remote'})),b=render(parse({workMode:'onsite'}));
  assert.notEqual(a.key,b.key);
  assert.equal(render(parse({workMode:'remote'})).key,a.key);
  const first=feedHarness();
  const buttons=nodes(first.render()).filter(n=>n.type==='button');
  buttons[1].props.onClick();
  assert.equal(nodes(first.render()).find(n=>n.type==='job-card').props.id,'b');
  const reset=feedHarness();
  assert.equal(nodes(reset.render()).find(n=>n.type==='job-card').props.id,'a');
});
for(const action of ['saved','passed']) test('filtered feed '+action+' persists only id/action and guards rapid duplicates', async () => {
  const f=feedHarness();
  const card=nodes(f.render()).find(n=>n.type==='job-card');
  const handler=action==='saved'?card.props.onSave:card.props.onPass;
  handler('a');handler('a');
  assert.deepEqual(f.calls,[['a',action]]);
  await f.h.flush();
  assert.equal(nodes(f.render()).find(n=>n.type==='job-card').props.id,'b');
});
test('failed Save keeps current card and pending filter navigation blocks actions', async () => {
  const f=feedHarness(async()=>({error:'Please try again.'}));
  nodes(f.render()).find(n=>n.type==='job-card').props.onSave('a');
  await f.h.flush();
  assert.equal(nodes(f.render()).find(n=>n.type==='job-card').props.id,'a');
  f.props.filtersPending=true;
  nodes(f.render()).find(n=>n.type==='job-card').props.onPass('a');
  assert.equal(f.calls.length,1);
});
test('Discover and shared JobCard use local avatars without company image requests', () => {
  for(const file of ['app/(app)/discover/discover-client.tsx','components/ui/job-card.tsx','app/(app)/skipped/skipped-client.tsx']) {
    const source=readFileSync(file,'utf8');
    assert.doesNotMatch(source,/ui-avatars|<img/);
    assert.match(source,/CompanyAvatar/);
  }
  const {CompanyAvatar}=loadTs('components/ui/company-avatar.tsx',{'@/lib/utils':{cn:(...s)=>s.join(' ')}});
  const avatar=CompanyAvatar({company:'Private Employer'});
  assert.equal(avatar.type,'span');
  assert.equal(avatar.props.children,'PE');
  assert.equal(avatar.props.src,undefined);
});
