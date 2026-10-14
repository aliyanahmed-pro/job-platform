import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import ts from 'typescript';

// Mirrors the module-stub harness used by the other server-boundary tests so the
// orchestrator can be exercised deterministically without a database or network.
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
const FOREIGN = '33333333-3333-4333-8333-333333333333';
const APPLICATION = '22222222-2222-4222-8222-222222222222';
const GENERATED_TEXT = 'Dear Hiring Manager, I am writing to express my interest in this role.';

const jobRow = (extra = {}) => ({
  title: 'Software Engineer', company: 'Example Co', description: 'Build and support services.',
  location: 'Remote', work_mode: 'remote', experience_level: 'mid',
  internal_job_note: 'PRIVATE_JOB_ROW', ...extra,
});
const applicationRow = (extra = {}) => ({
  id: APPLICATION, user_id: OWNER, job: jobRow(),
  resume_storage_path: 'private/secret-resume.pdf', internal_note: 'PRIVATE_APP_ROW', ...extra,
});
const profileRow = (extra = {}) => ({
  full_name: 'A. Example', headline: 'Software developer', preferred_job_types: ['backend roles'],
  resume_storage_path: 'private/secret-resume.pdf', ...extra,
});
const evidence = (tokens = ['python', 'sql']) => ({ status: 'success', evidence: { tokens, level: null } });

// Offline fixture approval, used only to prove the orchestration path. It is never
// produced by the production source, which stays default-deny.
const approvedPolicy = () => ({
  providerIdentity: 'offline-fixture', endpointIdentity: 'https://fixture.invalid/v1', modelIdentity: 'fixture-model',
  routingMode: 'direct', openRouterCompatible: false,
  verification: {
    verifiedAt: new Date().toISOString(),
    retention: { verified: true, source: 'offline fixture' },
    training: { verified: true, policy: 'disabled', source: 'offline fixture' },
    dataCollection: { verified: true, policy: 'deny', source: 'offline fixture' },
    routing: { verified: true, source: 'offline fixture' },
    applicationLogging: { reviewed: true, source: 'offline fixture' },
  },
});

function harness(options = {}) {
  const {
    owner = OWNER, application = applicationRow(), appError = null,
    profile = profileRow(), profileError = null,
    evidenceResult = evidence(), evidenceThrows = false,
    policy, // undefined by default: the production source is default-deny
    transportResult = { status: 'success', text: GENERATED_TEXT },
  } = options;

  const calls = { queries: [], evidence: 0, transport: 0, genericAI: 0, request: null, prompt: null };
  const db = {
    from(table) {
      const query = { table, columns: null, eq: [] };
      calls.queries.push(query);
      const builder = {
        select(columns) { query.columns = columns; return builder; },
        eq(key, value) { query.eq.push([key, value]); return builder; },
        async maybeSingle() {
          if (table === 'applications') {
            if (appError) return { data: null, error: appError };
            if (!application) return { data: null, error: null };
            // Faithful row-level ownership: an application is visible only when the
            // query is scoped to its owner. A foreign row stays hidden, and dropping the
            // loader's user_id filter would surface it, failing the foreign-owner test.
            const ownerScope = query.eq.find(([key]) => key === 'user_id');
            if (ownerScope && application.user_id !== ownerScope[1]) return { data: null, error: null };
            return { data: application, error: null };
          }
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
    './provider-policy-source': { currentProviderPolicyEvidence: () => policy },
  };
  const cache = new Map();
  const aiRequest = loadTs('lib/cover-letters/ai-request.ts', mocks, cache);
  mocks['../ai'] = {
    // Spy: the generic path must never be used for cover-letter generation.
    generateAIText: async () => { calls.genericAI++; return { status: 'failure', code: 'request_failed', error: 'unused' }; },
    // Fake transport: consumes the real single-use capability, performs no network.
    generateCoverLetterAIText: async request => {
      calls.transport++;
      calls.request = request;
      const prompt = aiRequest.consumeProtectedCoverLetterAIRequest(request);
      if (!prompt) return { status: 'failure', code: 'invalid_input', error: 'AI input is invalid or too large.' };
      calls.prompt = prompt;
      return typeof transportResult === 'function' ? transportResult(request) : transportResult;
    },
  };
  const generate = loadTs('lib/cover-letters/generate.ts', mocks, cache);
  return { calls, load: generate.generateCoverLetter, aiRequest };
}

const generateSource = () => readFileSync(path.resolve('lib/cover-letters/generate.ts'), 'utf8');

test('server-owned provider policy source remains default-deny with no provider approved', () => {
  const source = loadTs('lib/cover-letters/provider-policy-source.ts', { 'server-only': {} });
  assert.equal(source.currentProviderPolicyEvidence(), undefined);
});

test('application id is the only caller-supplied business input; extra arguments are ignored', async () => {
  const h = harness({ policy: approvedPolicy() });
  const result = await h.load(APPLICATION, { prompt: 'INJECT_ME', resumeText: 'INJECT_ME', provider: 'evil', model: 'evil' });
  assert.equal(result.status, 'success');
  assert.equal(h.calls.transport, 1);
  assert.doesNotMatch(JSON.stringify(result), /INJECT_ME|evil/u);
  assert.doesNotMatch(JSON.stringify(h.calls.prompt), /INJECT_ME|evil/u);
  // The public entry accepts exactly one parameter.
  assert.match(generateSource(), /function generateCoverLetter\(applicationId: unknown\)/u);
});

test('unauthenticated access fails safely and never queries or transports', async () => {
  const h = harness({ owner: null, policy: approvedPolicy() });
  const result = await h.load(APPLICATION);
  assert.deepEqual(result, { status: 'error', code: 'unauthenticated', message: 'Sign in to draft a cover letter.' });
  assert.deepEqual(h.calls.queries, []);
  assert.equal(h.calls.transport, 0);
});

test('an invalid application id fails safely without touching the database', async () => {
  const h = harness({ policy: approvedPolicy() });
  const result = await h.load('not-a-uuid');
  assert.equal(result.code, 'not_found');
  assert.deepEqual(h.calls.queries, []);
  assert.equal(h.calls.evidence, 0);
  assert.equal(h.calls.transport, 0);
});

test('a foreign-owner application is not_found, indistinguishable from missing, and never reaches transport', async () => {
  // A fully valid application row that exists but is owned by a different user.
  const foreignApplication = applicationRow({ user_id: FOREIGN });

  const foreign = harness({ owner: OWNER, application: foreignApplication, policy: approvedPolicy() });
  const foreignResult = await foreign.load(APPLICATION);
  const missing = harness({ owner: OWNER, application: null, policy: approvedPolicy() });
  const missingResult = await missing.load(APPLICATION);

  // The row is genuinely present and valid, only its owner differs from the caller.
  assert.equal(foreignApplication.user_id, FOREIGN);
  assert.notEqual(foreignApplication.user_id, OWNER);
  assert.equal(foreignResult.code, 'not_found');
  assert.equal(foreign.calls.transport, 0);
  assert.equal(foreign.calls.evidence, 0);

  // The loader scoped the query to the authenticated caller, so the foreign row was
  // excluded by ownership rather than by the row being absent.
  const applicationQuery = foreign.calls.queries.find(candidate => candidate.table === 'applications');
  assert.deepEqual(applicationQuery.eq, [['id', APPLICATION], ['user_id', OWNER]]);
  assert.deepEqual(foreignResult, missingResult);
  assert.equal(missing.calls.transport, 0);

  // Control: the identical row is reachable once the authenticated owner matches,
  // proving the fixture is valid and only the owner mismatch blocks generation.
  const owner = harness({ owner: FOREIGN, application: foreignApplication, policy: approvedPolicy() });
  const ownerResult = await owner.load(APPLICATION);
  assert.equal(ownerResult.status, 'success');
  assert.equal(owner.calls.transport, 1);
});

test('default provider policy blocks generation before any transport invocation', async () => {
  const h = harness();
  const result = await h.load(APPLICATION);
  assert.deepEqual(result, {
    status: 'error', code: 'provider_policy_blocked',
    message: 'Cover-letter drafting is unavailable until provider privacy review is complete.',
  });
  assert.equal(h.calls.evidence, 1); // context loaded first, then blocked
  assert.equal(h.calls.transport, 0);
  assert.equal(h.calls.genericAI, 0);
});

test('caller-supplied approval-like argument cannot bypass the provider-policy gate', async () => {
  const h = harness(); // server-owned source stays default-deny
  const result = await h.load(APPLICATION, approvedPolicy());
  assert.equal(result.code, 'provider_policy_blocked');
  assert.equal(h.calls.transport, 0);
});

test('stale and incomplete provider evidence block without transport invocation', async () => {
  const stale = approvedPolicy();
  stale.verification.verifiedAt = '2020-01-01T00:00:00.000Z';
  const incomplete = approvedPolicy();
  delete incomplete.verification.applicationLogging;
  for (const policy of [stale, incomplete]) {
    const h = harness({ policy });
    const result = await h.load(APPLICATION);
    assert.equal(result.code, 'provider_policy_blocked');
    assert.equal(h.calls.transport, 0);
  }
});

test('approved offline policy reaches the protected transport and returns the validated result', async () => {
  const h = harness({ policy: approvedPolicy() });
  const result = await h.load(APPLICATION);
  assert.deepEqual(result, { status: 'success', draft: GENERATED_TEXT, notices: [] });
  assert.equal(h.calls.transport, 1);
  assert.equal(h.calls.genericAI, 0);
  assert.equal(h.calls.evidence, 1);
});

test('the protected request is consumed exactly once by the transport boundary', async () => {
  const h = harness({ policy: approvedPolicy() });
  const result = await h.load(APPLICATION);
  assert.equal(result.status, 'success');
  assert.equal(h.calls.transport, 1);
  assert.ok(h.calls.request);
  // The real boundary already consumed it; a second consumption returns null.
  assert.equal(h.aiRequest.consumeProtectedCoverLetterAIRequest(h.calls.request), null);
});

test('the generic generateAIText path is never used for cover-letter generation', async () => {
  const h = harness({ policy: approvedPolicy() });
  await h.load(APPLICATION);
  assert.equal(h.calls.genericAI, 0);
  assert.doesNotMatch(generateSource(), /\bgenerateAIText\b/u);
});

test('caller cannot inject prompt text into the protected prompt', async () => {
  const h = harness({ policy: approvedPolicy() });
  await h.load(APPLICATION, { prompt: 'INJECT_ME_SYSTEM', resumeText: 'INJECT_ME_RESUME', system: 'INJECT_ME_SYSTEM' });
  assert.ok(h.calls.prompt);
  assert.doesNotMatch(JSON.stringify(h.calls.prompt), /INJECT_ME/u);
});

test('caller cannot choose provider or model; policy stays server-owned', async () => {
  const h = harness({ policy: approvedPolicy() });
  const result = await h.load(APPLICATION, { provider: 'evil-provider', model: 'evil-model' });
  assert.equal(result.status, 'success');
  assert.doesNotMatch(JSON.stringify(h.calls.prompt), /evil-provider|evil-model/u);
  assert.doesNotMatch(generateSource(), /providerIdentity|modelIdentity|routingMode/u);
});

test('a transport failure returns a sanitized canonical failure', async () => {
  const h = harness({
    policy: approvedPolicy(),
    transportResult: { status: 'failure', code: 'request_failed', error: 'PRIVATE_PROVIDER_DETAIL' },
  });
  const result = await h.load(APPLICATION);
  assert.deepEqual(result, {
    status: 'error', code: 'generation_failed', message: 'Cover-letter drafting failed. Please try again.',
  });
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE_PROVIDER_DETAIL|request_failed/u);
});

test('malformed or unsafe generated text returns a sanitized validation failure', async () => {
  for (const text of [
    '```json\n{"draft":"x"}\n```',
    'Here is the cover letter: I have 5 years of professional experience.',
    '{"draft":"x"}',
  ]) {
    const h = harness({ policy: approvedPolicy(), transportResult: { status: 'success', text } });
    const result = await h.load(APPLICATION);
    assert.deepEqual(result, {
      status: 'error', code: 'invalid_response', message: 'The generated cover letter could not be used. Please try again.',
    });
  }
});

test('orchestration performs no external network call during tests', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = () => { throw new Error('NETWORK_CALL'); };
  try {
    const h = harness({ policy: approvedPolicy() });
    const result = await h.load(APPLICATION);
    assert.equal(result.status, 'success');
  } finally {
    globalThis.fetch = original;
  }
});

test('the Phase 3E evidence provider is reused rather than reimplemented', async () => {
  const h = harness({ policy: approvedPolicy() });
  await h.load(APPLICATION);
  assert.equal(h.calls.evidence, 1);
  const source = generateSource();
  assert.doesNotMatch(source, /resume\/evidence|currentResumeEvidence|resume_storage_path/u);
});

test('the orchestrator cannot clone, serialize, or spread the opaque capability', () => {
  const source = generateSource();
  assert.doesNotMatch(source, /structuredClone|JSON\.stringify|Object\.assign|\.\.\.request/u);
});

test('no raw database row or internal error escapes the orchestrator', async () => {
  const success = harness({ policy: approvedPolicy() });
  const ok = await success.load(APPLICATION);
  assert.equal(ok.status, 'success');
  assert.doesNotMatch(JSON.stringify(ok), /PRIVATE_APP_ROW|PRIVATE_JOB_ROW|private\/secret-resume\.pdf/u);

  const failed = harness({ appError: { message: 'PRIVATE_DB' }, policy: approvedPolicy() });
  const error = await failed.load(APPLICATION);
  assert.equal(error.code, 'context_unavailable');
  assert.doesNotMatch(JSON.stringify(error), /PRIVATE_DB/u);
  assert.equal(failed.calls.transport, 0);
});
