import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import ts from 'typescript';
import { Parameter, types as postgresTypes } from '../node_modules/postgres/src/types.js';

function load(file, mocks = {}, cache = new Map()) {
  const filename = path.resolve(file);
  if (cache.has(filename)) return cache.get(filename).exports;
  const loadedModule = { exports: {} }; cache.set(filename, loadedModule);
  const native = createRequire(filename);
  const require = name => {
    if (name === 'server-only') return {};
    if (Object.hasOwn(mocks, name)) return mocks[name];
    if (name.endsWith('.mjs')) return native(name);
    if (name.startsWith('.') || name.startsWith('@/')) {
      const base = name.startsWith('@/') ? path.resolve(name.slice(2)) : path.resolve(path.dirname(filename), name);
      const target = [base + '.ts', base].find(existsSync);
      return load(target, mocks, cache);
    }
    return native(name);
  };
  const code = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  new Function('require', 'module', 'exports', code)(require, loadedModule, loadedModule.exports);
  return loadedModule.exports;
}
const { reuseResumeEvidence } = load('lib/resume/evidence/core.ts');
const { PROCESSING } = load('lib/resume/evidence/types.ts');
const pure = load('lib/jobs/keyword-match.ts');
const OWNER = '11111111-1111-4111-8111-111111111111';
const HASH = 'sha256:' + 'a'.repeat(64);
const expected = { ...PROCESSING, profile_path: OWNER + '/a.pdf', bucket: 'resumes', storage_path: OWNER + '/a.pdf',
  storage_object_id: 'object-a', storage_version_id: 'version-a', storage_etag: '"a"', content_size: 100 };
const payload = pure.deriveResumeKeywordEvidence('Senior Python Engineer\nPython and SQL experience.');
const copy = value => structuredClone(value);

/** Local state-machine fake; SQL itself is inspected below, never executed. */
function fixture() {
  let row = null, selected = expected.profile_path, now = 0, revision = 0;
  const calls = { acquire: 0, parse: 0, publish: 0 };
  let binding = copy(expected), failure = false;
  const matches = e => row && Object.entries(e).filter(([k]) => k !== 'profile_path').every(([k,v]) => row[k] === v);
  const valid = (e, t) => selected === e.profile_path && matches(e) && row.state === 'extracting'
    && row.source_revision === t.source_revision && row.fencing_token === t.fencing_token && row.lease_until > now;
  const store = {
    async claim(e) {
      if (selected !== e.profile_path) return null;
      const canonicalPath = selected.includes('/') ? selected : OWNER + '/' + selected;
      if (e.storage_path !== canonicalPath) throw Error('Evidence source path mismatch');
      if (matches(e)) {
        if (row.state === 'ready') return copy(row);
        if (row.state === 'extracting' && row.lease_until > now || row.state === 'failed' && row.retry_after > now) return null;
        row.fencing_token = String(Number(row.fencing_token) + 1);
      } else row = { ...copy(e), user_id: OWNER, source_key: 'primary_resume', source_revision: 'revision-' + ++revision, fencing_token: '1' };
      Object.assign(row, { state: 'extracting', lease_until: now + 60, content_sha256: null, evidence: null });
      return copy(row);
    },
    async read(e) { return selected === e.profile_path && matches(e) && row.state === 'ready' ? copy(row) : null; },
    async bind(e,t,hash) { if (!valid(e,t) || row.content_sha256 !== null) return false; row.content_sha256 = hash; return true; },
    async publish(e,t,hash,p) {
      calls.publish++;
      if (!valid(e,t) || row.content_sha256 !== hash) return false;
      Object.assign(row, { state: 'ready', evidence: copy(p), lease_until: null }); return true;
    },
    async fail(e,t) {
      if (valid(e,t)) Object.assign(row, { state: 'failed', content_sha256: null, evidence: null, lease_until: null, retry_after: now + 30 });
    },
  };
  const d = { owner: OWNER, expected: copy(expected), store,
    current: async () => binding && copy(binding),
    acquire: async () => { calls.acquire++; return { bytes: new Uint8Array(100), hash: HASH }; },
    parse: async () => { calls.parse++; return failure ? { status: 'extraction_failed' }
      : { status: 'success', text: 'Senior Python Engineer\nPython and SQL experience.', contentHash: HASH }; },
  };
  return { d, calls, store, get row() { return row; }, time(n) { now += n; },
    selection(p) { if (p !== selected) row = null; selected = p; },
    binding(p) { binding = p; }, fail(value) { failure = value; },
    seed() { row = { ...copy(expected), user_id: OWNER, source_key: 'primary_resume', source_revision: 'ready-1',
      fencing_token: '1', state: 'ready', evidence: copy(payload), content_sha256: HASH }; },
  };
}
test('A: current generation hit performs no acquisition or parsing', async () => {
  const f = fixture(); f.seed(); assert.deepEqual(await reuseResumeEvidence(f.d), payload);
  assert.equal(f.calls.acquire, 0); assert.equal(f.calls.parse, 0);
});
test('B: processing version mismatch obtains new revision and extraction', async () => {
  for (const key of Object.keys(PROCESSING)) {
    const f = fixture(); f.seed(); f.row[key] = 'old';
    assert.deepEqual(await reuseResumeEvidence(f.d), payload);
    assert.equal(f.calls.parse, 1); assert.notEqual(f.row.source_revision, 'ready-1');
  }
});
test('C: fresh preferences change scores while derived evidence is reused', async () => {
  const f = fixture(); f.seed();
  const jobs = [{ id: 'j', title: 'Python Engineer', description: '' }];
  const first = pure.scoreKeywordMatches(jobs, { profileKeywords: ['python'], resumeEvidence: await reuseResumeEvidence(f.d) });
  const second = pure.scoreKeywordMatches(jobs, { profileKeywords: ['rust'], resumeEvidence: await reuseResumeEvidence(f.d) });
  assert.ok(first[0].personalizedMatchScore > second[0].personalizedMatchScore); assert.equal(f.calls.parse, 0);
});
for (const [label, selection] of [['D: replacement', OWNER + '/b.pdf'], ['E: cleared reference', null]]) {
  test(label + ' rejects old evidence', async () => {
    const f = fixture(); f.seed(); f.selection(selection);
    assert.equal(await reuseResumeEvidence(f.d), null); assert.equal(f.calls.parse, 0);
  });
}
for (const [label, changes] of [['F: overwrite', { storage_version_id: 'b', storage_etag: '"b"' }],
  ['G: delete/reinsert', { storage_object_id: 'new-object', storage_version_id: 'c' }]]) {
  test(label + ' rejects prior row and rebinds', async () => {
    const f = fixture(); f.seed(); const newBinding = { ...expected, ...changes };
    f.binding(newBinding);
    assert.equal(await reuseResumeEvidence(f.d), null);
    f.d.expected = newBinding;
    assert.deepEqual(await reuseResumeEvidence(f.d), payload); assert.equal(f.calls.parse, 1);
    assert.notEqual(f.row.source_revision, 'ready-1');
  });
}
test('H: missing/error metadata fails closed', async () => {
  const f = fixture(); f.seed(); f.binding(null); assert.equal(await reuseResumeEvidence(f.d), null);
  f.d.current = async () => { throw Error('PRIVATE'); }; assert.equal(await reuseResumeEvidence(f.d), null);
});
for (const [name, change] of [
  ['I: replacement', f => f.selection(OWNER + '/b.pdf')],
  ['J: deletion', f => f.selection(null)],
  ['K: ABA', async f => { f.selection(OWNER + '/b.pdf'); f.selection(expected.profile_path); await f.store.claim(expected); }],
  ['L: wrong token', (f,t) => { t.fencing_token = '100'; }],
  ['M: wrong revision', (f,t) => { t.source_revision = 'old'; }],
  ['N: expired lease', f => f.time(61)],
]) test(name + ' publication affects zero and never recreates deleted state', async () => {
  const f = fixture(), ticket = await f.store.claim(expected);
  assert.equal(await f.store.bind(expected, ticket, HASH), true);
  await change(f, ticket);
  assert.equal(await f.store.publish(expected, ticket, HASH, payload), false);
});
test('O: duplicate publication affects zero', async () => {
  const f = fixture(), ticket = await f.store.claim(expected);
  await f.store.bind(expected, ticket, HASH);
  assert.equal(await f.store.publish(expected, ticket, HASH, payload), true);
  assert.equal(await f.store.publish(expected, ticket, HASH, payload), false);
});
test('P: concurrent same-generation calls acquire and parse once', async () => {
  const f = fixture();
  const results = await Promise.all([reuseResumeEvidence(f.d), reuseResumeEvidence(f.d)]);
  assert.equal(results.filter(Boolean).length, 1); assert.equal(f.calls.acquire, 1); assert.equal(f.calls.parse, 1);
});
test('Q: failed extraction clears payload, cooldown then new token denies old worker', async () => {
  const f = fixture(), old = await f.store.claim(expected);
  await f.store.fail(expected, old); assert.equal(await f.store.claim(expected), null);
  f.time(31); const next = await f.store.claim(expected); assert.notEqual(next.fencing_token, old.fencing_token);
  await f.store.bind(expected, next, HASH);
  assert.equal(await f.store.publish(expected, old, HASH, payload), false);
  assert.equal(await f.store.publish(expected, next, HASH, payload), true);
  const failed = fixture(); failed.fail(true);
  assert.equal(await reuseResumeEvidence(failed.d), null); assert.equal(failed.row.state, 'failed');
  assert.equal(failed.row.evidence, null);
});
test('R: owner mismatch rejected without extraction or exposure', async () => {
  const f = fixture(); f.seed(); f.row.user_id = 'other';
  assert.equal(await reuseResumeEvidence(f.d), null); assert.equal(f.calls.parse, 0);
});
test('S: payload is sorted distinct tokens and optional level; rejects prose/extra fields', () => {
  assert.deepEqual(Object.keys(payload).sort(), ['level','tokens']);
  assert.equal(payload.tokens.includes('Python and SQL experience.'), false);
  for (const bad of [{ ...payload, text: 'secret prose' }, { ...payload, tokens: ['a full sentence'] },
    { ...payload, tokens: ['python','python'] }, { ...payload, tokens: ['x'.repeat(101)] },
    { ...payload, level: { rank: 8, track: 'individual' } }]) assert.equal(pure.validateResumeKeywordEvidence(bad), null);
  const job = { id: 'j', title: 'Senior Python Engineer', description: 'SQL' };
  assert.deepEqual(pure.scoreKeywordMatches([job], { resumeEvidence: payload }),
    pure.scoreKeywordMatches([job], { resumeText: 'Senior Python Engineer\nPython and SQL experience.' }));
});
test('T: normal profile-save upsert omits resume reference', () => {
  const source = readFileSync('app/actions/profile.ts','utf8');
  assert.doesNotMatch(source, /resume_storage_path\s*:/);
});
test('U: all three loaders use shared matcher and its evidence provider', () => {
  for (const page of ['discover','search','saved']) assert.match(readFileSync('lib/supabase/' + page + '.ts','utf8'), /withPersonalizedMatch/);
  assert.match(readFileSync('lib/jobs/personalized-match.ts','utf8'), /currentResumeEvidence\(\)/);
});
test('V: coordinator contains unavailable exceptions and denies mismatched hash', async () => {
  const f = fixture(); f.d.store.claim = async () => { throw Error('PRIVATE'); };
  assert.equal(await reuseResumeEvidence(f.d), null);
  const g = fixture(); g.d.parse = async () => ({ status: 'success', text: 'Python', contentHash: 'wrong' });
  assert.equal(await reuseResumeEvidence(g.d), null); assert.equal(g.calls.publish, 0);
});
test('profile changes during parsing cause discard; Storage changes before publish cause discard', async () => {
  for (const mutate of [f => f.selection(null), f => f.binding({ ...expected, storage_version_id: 'b' })]) {
    const f = fixture(), parse = f.d.parse;
    f.d.parse = async bytes => { const result = await parse(bytes); mutate(f); return result; };
    assert.equal(await reuseResumeEvidence(f.d), null);
  }
});
test('profile ABA during hit validation is denied by row revision recheck', async () => {
  const f = fixture(); f.seed();
  f.d.current = async () => { f.selection(null); f.selection(expected.profile_path); f.seed(); f.row.source_revision = 'new'; return expected; };
  assert.equal(await reuseResumeEvidence(f.d), null);
});

function storageFixture(metadata = {}) {
  const bytes = new Uint8Array([1,2,3]);
  let info = { id: 'object-a', version: 'a', name: expected.storage_path, bucketId: 'resumes', size: 3, etag: '"a"', ...metadata };
  const selectors = [], calls = [];
  const client = { storage: { from(bucket) { assert.equal(bucket, 'resumes'); return {
    async info(p) { calls.push(p); return { data: info, error: null }; },
    download(p, opts, params) {
      selectors.push(opts); assert.equal(params.cache, 'no-store'); assert.ok(params.signal);
      return { asStream: async () => ({ error: null, data: new ReadableStream({ start(c) { c.enqueue(bytes); c.close(); } }) }) };
    },
  }; } } };
  const snapshot = load('lib/resume/evidence/snapshot.ts');
  return { client, snapshot, selectors, calls, change(p) { info = { ...info, ...p }; } };
}
test('snapshot uses authoritative metadata, exact version, bounded bytes/hash, metadata after', async () => {
  const f = storageFixture(), binding = await f.snapshot.currentBinding(f.client, expected.storage_path);
  const snapshot = await f.snapshot.acquireSnapshot(f.client, binding);
  assert.equal(snapshot.hash, 'sha256:039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81');
  assert.deepEqual(f.selectors, [{ versionId: 'a' }]); assert.equal(f.calls.length, 2);
  f.change({ version: 'b' }); assert.equal(await f.snapshot.acquireSnapshot(f.client, binding), null);
});
for (const patch of [{ version: '' }, { id: '' }, { bucketId: 'other' }, { name: 'other' }, { size: undefined },
  { size: 10485761 }, { isDeleteMarker: true }, { archivedAt: 'date' }, { etag: '' }]) {
  test('ambiguous metadata rejected: ' + JSON.stringify(patch), async () => {
    const f = storageFixture(patch); assert.equal(await f.snapshot.currentBinding(f.client, expected.storage_path), null);
  });
}
test('draft SQL contract: RLS, transactional trigger, profile first, UPDATE-only publication', () => {
  const sql = readFileSync('supabase/migrations/202609300001_resume_keyword_evidence.sql','utf8');
  assert.match(sql, /references public\.profiles\(id\) on delete cascade/i);
  assert.match(sql, /force row level security/i);
  assert.match(sql, /old\.resume_storage_path is distinct from new\.resume_storage_path/i);
  assert.match(sql, /request\.app_user_id/); assert.match(sql, /for update nowait/i);
  const pub = sql.split("elsif p_action = 'publish' then")[1].split("elsif p_action = 'fail' then")[0];
  assert.match(pub, /update resume_private\.resume_keyword_evidence/);
  assert.doesNotMatch(pub.replace(/--[^\n]*/g,''), /\binsert\b|\bupsert\b|on conflict/i);
  for (const term of ['source_revision','fencing_token','lease_until > clock_timestamp()','content_sha256','p_expected','user_id = owner_id']) assert.ok(pub.includes(term));
  assert.doesNotMatch(sql, /grant.*on public\.profiles/i);
  assert.match(sql, /if affected > 1 then raise exception/);
});
test('backend parameterization, transaction-local identity and commit result interpretation', async () => {
  const calls = [], config = [];
  let result = 1;
  const fake = (_url, options) => {
    config.push(options);
    return { begin: async fn => {
      calls.push('BEGIN');
      const value = await fn(Object.assign(async (strings, ...values) => {
        calls.push({ sql: strings.join('?'), values });
        return [{ result }];
      }, { json: value => new Parameter(value, 3802) }));
      calls.push('COMMIT'); return value;
    } };
  };
  const old = Object.fromEntries(['RESUME_EVIDENCE_ENABLED','RESUME_EVIDENCE_DATABASE_URL','RESUME_EVIDENCE_CA_FILE'].map(k => [k,process.env[k]]));
  try {
    process.env.RESUME_EVIDENCE_ENABLED = 'true';
    process.env.RESUME_EVIDENCE_DATABASE_URL = 'postgres://resume_evidence_backend.project:fake@localhost:6543/postgres';
    process.env.RESUME_EVIDENCE_CA_FILE = 'mock-only';
    const { evidenceStore } = load('lib/resume/evidence/backend.ts', { postgres: fake, 'node:fs': { readFileSync: () => 'MOCK CA' } });
    const store = evidenceStore(OWNER), ticket = { source_revision: 'r', fencing_token: '1' };
    assert.equal(await store.publish(expected,ticket,HASH,payload), true);
    result = 0; assert.equal(await store.publish(expected,ticket,HASH,payload), false);
    result = 2; await assert.rejects(store.publish(expected,ticket,HASH,payload), /invariant/);
    assert.equal(config[0].prepare, false); assert.equal(config[0].ssl.rejectUnauthorized, true);
    assert.match(calls[1].sql, /request\.app_user_id.*true/s); assert.equal(calls[1].values[0], OWNER);
    assert.ok(calls.includes('COMMIT'));
  } finally {
    for (const [k,v] of Object.entries(old)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
});


for (const seeded of [false, true]) {
  test('mismatched paths cannot ' + (seeded ? 'rebind existing evidence' : 'create evidence'), async () => {
    for (const storage_path of [OWNER + '/wrong.pdf', 'other-owner/a.pdf', null, undefined]) {
      const f = fixture(); if (seeded) f.seed();
      const before = copy(f.row);
      await assert.rejects(f.store.claim({ ...expected, storage_path }), /source path mismatch/);
      assert.deepEqual(f.row, before);
    }
  });
}
test('legacy filename derives owner path and rejects a different filename', async () => {
  const f = fixture(); f.selection('a.pdf');
  const e = { ...expected, profile_path: 'a.pdf' };
  assert.equal((await f.store.claim(e)).storage_path, OWNER + '/a.pdf');
  const before = copy(f.row);
  await assert.rejects(f.store.claim({ ...e, storage_path: OWNER + '/b.pdf' }), /source path mismatch/);
  assert.deepEqual(f.row, before);
});
test('SQL derives inserted path from locked profile and rejects mismatch before any evidence access', () => {
  const sql = readFileSync('supabase/migrations/202609300001_resume_keyword_evidence.sql','utf8');
  const body = sql.split('create function resume_private.evidence_access(')[1];
  const lock = body.indexOf("evidence_lock_profile(p_expected->>'profile_path') is not true");
  const derive = body.indexOf('validated_storage_path := case');
  const reject = body.indexOf("(p_expected->>'storage_path') is distinct from validated_storage_path");
  const access = body.indexOf('select * into r');
  assert.ok(lock >= 0 && derive > lock && reject > derive && access > reject);
  assert.ok(body.slice(reject, access).includes("raise exception 'Evidence source path mismatch'"));
  assert.ok(body.includes("then owner_id::text || '/' || (p_expected->>'profile_path')"));
  assert.ok(body.includes("else p_expected->>'profile_path'"));
  assert.ok(body.includes("owner_id, p_expected->>'bucket', validated_storage_path,"));
  assert.ok(!body.includes("owner_id, p_expected->>'bucket', p_expected->>'storage_path',"));
});

test('backend sends object JSON parameters once for every action, including diagnostic, and null for claim/read', async () => {
  const seen = [];
  const fake = () => ({ begin: async fn => fn(Object.assign(async (strings, ...values) => {
    const sql = strings.join('?');
    if (sql.includes('jsonb_typeof') || sql.includes('evidence_access')) {
      const parameters = sql.includes('evidence_access') ? values.slice(1) : values;
      const decoded = parameters.map(value => {
        if (value === null) return null; // Driver Bind emits SQL NULL directly.
        assert.ok(value instanceof Parameter, 'JSON objects must use typed driver parameters');
        assert.equal(value.type, 3802);
        assert.equal(typeof value.value, 'object', 'pre-stringified JSON is forbidden');
        // Exercise the installed driver serializer/parser, not a substitute encoding.
        return postgresTypes.json.parse(postgresTypes.json.serialize(value.value));
      });
      assert.deepEqual(decoded[0], expected);
      if (sql.includes('jsonb_typeof')) {
        assert.deepEqual(decoded[1], expected);
        return [{ expected_json_type: 'object', profile_path_present: true }];
      }
      seen.push({ action: values[0], payload: decoded[1] });
      return [{ result: ['claim', 'read'].includes(values[0]) ? null : 1 }];
    }
    if (sql.includes('current_setting')) return [{ owner_setting: OWNER }];
    if (sql.includes('evidence_lock_profile')) return [{ guard_passed: true }];
    return [{}];
  }, { json: value => new Parameter(value, 3802) })) });
  const names = ['NODE_ENV', 'RESUME_EVIDENCE_ENABLED', 'RESUME_EVIDENCE_DATABASE_URL', 'RESUME_EVIDENCE_CA_FILE'];
  const old = Object.fromEntries(names.map(k => [k, process.env[k]]));
  try {
    process.env.NODE_ENV = 'development';
    process.env.RESUME_EVIDENCE_ENABLED = 'true';
    process.env.RESUME_EVIDENCE_DATABASE_URL = 'postgres://resume_evidence_backend.project:fake@localhost:6543/postgres';
    process.env.RESUME_EVIDENCE_CA_FILE = 'mock-only';
    const { evidenceStore } = load('lib/resume/evidence/backend.ts', {
      postgres: fake, 'node:fs': { readFileSync: () => 'MOCK CA' },
    });
    const store = evidenceStore(OWNER);
    const ticket = { source_revision: 'revision', fencing_token: '1' };
    assert.equal(await store.claim(expected), null);
    assert.equal(await store.read(expected), null);
    assert.equal(await store.bind(expected, ticket, HASH), true);
    assert.equal(await store.publish(expected, ticket, HASH, payload), true);
    await store.fail(expected, ticket);
    assert.deepEqual(seen, [
      { action: 'claim', payload: null }, { action: 'read', payload: null },
      { action: 'bind', payload: { ...ticket, content_sha256: HASH } },
      { action: 'publish', payload: { ...ticket, content_sha256: HASH, evidence: payload } },
      { action: 'fail', payload: ticket },
    ]);
  } finally {
    for (const [k, v] of Object.entries(old)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
});