import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import ts from 'typescript';

// Mirrors the module-stub harness used by the other server-boundary tests so the
// loader can be exercised deterministically without a database or network.
function loadTs(file, mocks = {}, cache = new Map()) {
  const filename = path.resolve(file);
  if (cache.has(filename)) return cache.get(filename).exports;
  const loadedModule = { exports: {} };
  cache.set(filename, loadedModule);
  const nativeRequire = createRequire(filename);
  const localRequire = name => {
    if (Object.hasOwn(mocks, name)) return mocks[name];
    if (name.startsWith('@/') || name.startsWith('.')) {
      const base = name.startsWith('@/') ? path.resolve(name.slice(2)) : path.resolve(path.dirname(filename), name);
      const resolved = [base + '.ts', base + '.tsx', path.join(base, 'index.ts')].find(existsSync);
      assert.ok(resolved, 'Resolve ' + name);
      return loadTs(resolved, mocks, cache);
    }
    return nativeRequire(name);
  };
  const { outputText } = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  new Function('require', 'module', 'exports', outputText)(localRequire, loadedModule, loadedModule.exports);
  return loadedModule.exports;
}

const OWNER = '11111111-1111-4111-8111-111111111111';
const APPLICATION = '22222222-2222-4222-8222-222222222222';

const jobRow = (extra = {}) => ({
  title: 'Software Engineer', company: 'Example Co', description: 'Build and support services.',
  location: 'Remote', work_mode: 'remote', experience_level: 'mid', ...extra,
});
const applicationRow = (extra = {}) => ({ id: APPLICATION, user_id: OWNER, job: jobRow(), ...extra });
const profileRow = (extra = {}) => ({
  full_name: 'A. Example', headline: 'Software developer', preferred_job_types: ['backend roles'], ...extra,
});
const evidence = (tokens = ['python', 'sql']) => ({ status: 'success', evidence: { tokens, level: null } });

function harness({
  owner = OWNER, application = applicationRow(), appError = null,
  profile = profileRow(), profileError = null, evidenceResult = evidence(), evidenceThrows = false,
} = {}) {
  const calls = { queries: [], evidence: 0 };
  const db = {
    from(table) {
      const query = { table, columns: null, eq: [] };
      calls.queries.push(query);
      const builder = {
        select(columns) { query.columns = columns; return builder; },
        eq(key, value) { query.eq.push([key, value]); return builder; },
        async maybeSingle() {
          if (table === 'applications') return { data: application, error: appError };
          if (table === 'profiles') return { data: profile, error: profileError };
          throw new Error('Unexpected table: ' + table);
        },
      };
      return builder;
    },
  };
  const mocks = {
    'server-only': {},
    '@/lib/auth/claims': { getClaims: async () => (owner ? { sub: owner } : null) },
    '@/lib/supabase/server': { createClient: async () => db },
    '@/lib/resume/evidence/current': {
      currentResumeEvidence: async () => {
        calls.evidence++;
        if (evidenceThrows) throw new Error('PRIVATE_EVIDENCE');
        return evidenceResult;
      },
    },
  };
  return { calls, load: loadTs('lib/cover-letters/context.ts', mocks).loadCoverLetterContext };
}

const query = (calls, table) => calls.queries.find(candidate => candidate.table === table);

test('invalid application id returns the canonical not_found result without touching the database', async () => {
  const h = harness();
  assert.deepEqual(await h.load('not-a-uuid'), {
    status: 'error', code: 'not_found', message: 'Application not found or not accessible.',
  });
  assert.deepEqual(h.calls.queries, []);
  assert.equal(h.calls.evidence, 0);
});

test('missing owner is unauthenticated and never loads application or evidence', async () => {
  const h = harness({ owner: null });
  assert.equal((await h.load(APPLICATION)).code, 'unauthenticated');
  assert.deepEqual(h.calls.queries, []);
  assert.equal(h.calls.evidence, 0);
});

test('loader returns minimized canonical sources with owner-scoped application and profile queries', async () => {
  const h = harness();
  const result = await h.load(APPLICATION);
  assert.equal(result.status, 'success');
  assert.equal(result.context.applicationId, APPLICATION);
  assert.equal(result.context.userId, OWNER);
  assert.deepEqual(result.context.profileAssertions, { fullName: 'A. Example', headline: 'Software developer' });
  assert.deepEqual(result.context.profilePreferences, ['backend roles']);
  assert.deepEqual(result.context.resumeKeywordEvidence.tokens, ['python', 'sql']);
  assert.deepEqual(result.context.jobSource, {
    title: 'Software Engineer', company: 'Example Co', description: 'Build and support services.',
    location: 'Remote', workMode: 'remote', experienceLevel: 'mid',
  });
  assert.deepEqual(result.context.notices, []);

  const application = query(h.calls, 'applications');
  assert.equal(application.columns, '*, job:jobs(*)');
  assert.deepEqual(application.eq, [['id', APPLICATION], ['user_id', OWNER]]);
  const profiles = query(h.calls, 'profiles');
  assert.equal(profiles.columns, 'full_name, headline, preferred_job_types');
  assert.deepEqual(profiles.eq, [['id', OWNER]]);
  assert.equal(h.calls.evidence, 1);
  assert.doesNotMatch(JSON.stringify(result), /resume_storage_path|preferred_locations|experience_level"/);
});

test('missing or foreign application is not_found and evidence is never loaded', async () => {
  const h = harness({ application: null });
  assert.equal((await h.load(APPLICATION)).code, 'not_found');
  assert.equal(h.calls.evidence, 0);
});

test('application query failure is context_unavailable, not a limited state', async () => {
  const h = harness({ appError: { message: 'PRIVATE_DB' } });
  const result = await h.load(APPLICATION);
  assert.equal(result.code, 'context_unavailable');
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE_DB/);
  assert.equal(h.calls.evidence, 0);
});

test('missing or invalid linked job is job_required', async () => {
  const noJob = harness({ application: { id: APPLICATION, user_id: OWNER, job: null } });
  assert.equal((await noJob.load(APPLICATION)).code, 'job_required');
  assert.equal(noJob.calls.evidence, 0);
  const blankTitle = harness({ application: applicationRow({ job: jobRow({ title: '   ' }) }) });
  assert.equal((await blankTitle.load(APPLICATION)).code, 'job_required');
});

test('profile query failure is context_unavailable and optional profile absence is limited_profile', async () => {
  const failed = harness({ profileError: { message: 'PRIVATE_DB' } });
  assert.equal((await failed.load(APPLICATION)).code, 'context_unavailable');

  const absent = harness({ profile: null });
  const result = await absent.load(APPLICATION);
  assert.equal(result.status, 'success');
  assert.deepEqual(result.context.profileAssertions, {});
  assert.deepEqual(result.context.profilePreferences, []);
  assert.deepEqual(result.context.notices, ['limited_profile']);
});

test('unavailable or failed resume evidence is optional and reported exactly once', async () => {
  for (const options of [{ evidenceResult: { status: 'unavailable' } }, { evidenceThrows: true }]) {
    const h = harness(options);
    const result = await h.load(APPLICATION);
    assert.equal(result.status, 'success');
    assert.deepEqual(result.context.resumeKeywordEvidence.tokens, []);
    assert.deepEqual(result.context.notices, ['resume_evidence_unavailable']);
  }
});

test('duplicate and oversized evidence tokens are deduplicated and sliced to the cover-letter bound', async () => {
  const duplicates = harness({ evidenceResult: evidence(['sql', 'sql', 'python']) });
  const deduped = await duplicates.load(APPLICATION);
  assert.deepEqual(deduped.context.resumeKeywordEvidence.tokens, ['sql', 'python']);

  const many = Array.from({ length: 45 }, (_, index) => 't' + String(index).padStart(2, '0'));
  const h = harness({ evidenceResult: evidence(many) });
  const result = await h.load(APPLICATION);
  assert.equal(result.context.resumeKeywordEvidence.tokens.length, 40);
  assert.deepEqual(result.context.resumeKeywordEvidence.tokens, many.slice(0, 40));
});

test('combined gaps produce deduplicated canonical notices and missing description adds limited_job_context', async () => {
  const h = harness({
    profile: null, evidenceResult: { status: 'unavailable' },
    application: applicationRow({ job: jobRow({ description: '' }) }),
  });
  const result = await h.load(APPLICATION);
  assert.equal(result.status, 'success');
  assert.deepEqual(result.context.notices, ['limited_profile', 'resume_evidence_unavailable', 'limited_job_context']);
  assert.deepEqual(new Set(result.context.notices).size, result.context.notices.length);
});
