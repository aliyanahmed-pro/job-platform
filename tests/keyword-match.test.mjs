import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

function compile(file, mocks = {}, logs = []) {
  const loadedModule = { exports: {} };
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const denied = () => { throw Error('Unexpected external dependency'); };
  const log = (...args) => logs.push(args);
  new Function('require', 'module', 'exports', 'fetch', 'console', 'process', outputText)(
    name => {
      if (Object.hasOwn(mocks, name)) return mocks[name];
      throw Error('Unexpected import: ' + name);
    },
    loadedModule, loadedModule.exports, denied, { log, warn: log, error: log, info: log, debug: log }, undefined,
  );
  return loadedModule.exports;
}

const pure = compile('lib/jobs/keyword-match.ts');
const { scoreKeywordMatch: score, scoreKeywordMatches: batch, KEYWORD_MATCH_LIMITS: limits } = pure;
const job = (title = '', description = '') => ({ id: 'job-1', title, description });

for (const [name, title, description, evidence, expected] of [
  ['exact title keyword', 'Python Developer', '', { profileKeywords: ['python'] }, 70],
  ['description only', 'Developer', 'Uses Python', { profileKeywords: ['python'] }, 35],
  ['multi-word phrase', 'Senior data engineer', '', { profileKeywords: ['data engineer'] }, 70],
  ['phrase order matters', 'engineer data', '', { profileKeywords: ['data engineer'] }, 0],
  ['case normalization', 'PYTHON', '', { profileKeywords: ['PyThOn'] }, 70],
  ['punctuation and whitespace', 'Data-Engineer, (remote)', '', { profileKeywords: ['  DATA\t engineer! '] }, 70],
  ['Unicode compatibility', 'ＰＹＴＨＯＮ', '', { profileKeywords: ['python'] }, 70],
  ['Unicode combining marks', 'Développeur', '', { profileKeywords: ['De\u0301veloppeur'] }, 70],
  ['duplicate normalized keywords', 'Python', '', { profileKeywords: ['Python', 'python!', 'ＰＹＴＨＯＮ'] }, 70],
  ['duplicate job occurrences', 'Python Python', 'Python Python', { profileKeywords: ['python'] }, 70],
  ['substring false positive', 'Javascript', 'reaction', { profileKeywords: ['java', 'react'] }, 0],
  ['phrase substring false positive', 'Metadata engineering', '', { profileKeywords: ['data engineer'] }, 0],
  ['do not bridge short words', 'data a engineer', '', { profileKeywords: ['data engineer'] }, 0],
  ['do not bridge job fields', 'data', 'engineer', { profileKeywords: ['data engineer'] }, 0],
  ['missing profile', 'Python', '', { resumeText: 'Python' }, 30],
  ['missing resume', 'Python', '', { profileKeywords: ['python'], resumeText: null }, 70],
  ['missing both', 'Python', '', {}, 0],
  ['empty fields', '', '', { profileKeywords: ['python'], resumeText: 'python' }, 0],
  ['profile coverage denominator', 'Python', '', { profileKeywords: ['python', 'rust'] }, 35],
  ['profile title plus description', 'Python', 'Rust', { profileKeywords: ['python', 'rust'] }, 53],
  ['both channels full', 'Python', 'SQL', { profileKeywords: ['python'], resumeText: 'Python SQL' }, 100],
  ['resume adds independent support', 'Python', 'SQL', { profileKeywords: ['python'], resumeText: 'SQL' }, 80],
  ['resume title weight', 'Python', 'SQL', { resumeText: 'Python' }, 20],
  ['resume description weight', 'Python', 'SQL', { resumeText: 'SQL' }, 10],
  ['unrelated evidence', 'Accountant', 'Bookkeeping', { profileKeywords: ['python'], resumeText: 'Rust SQL' }, 0],
  ['no single-character or numeric evidence', 'a x 2026', '', { profileKeywords: ['a', 'x', '2026'], resumeText: 'a x 2026' }, 0],
  ['resume boilerplate excluded', 'Job role', 'We are seeking a candidate with experience', { resumeText: 'job role candidate experience' }, 0],
  ['explicit phrase retains stop words', 'Director of engineering', '', { profileKeywords: ['director of engineering'] }, 70],
  ['technical punctuation preserved', 'C++ C# Node.js', '', { profileKeywords: ['c++', 'c#', 'node.js'] }, 70],
  ['different technical tokens', 'C++ Node.js', '', { profileKeywords: ['c#', 'node'] }, 0],
  ['resume substrings rejected', 'Java React', '', { resumeText: 'Javascript reaction' }, 0],
]) {
  test(name, () => assert.equal(score(job(title, description), evidence), expected));
}

test('duplicate resume/job occurrences cannot inflate either channel', () => {
  const evidence = { profileKeywords: ['python', 'rust'], resumeText: 'python sql' };
  const baseline = score(job('Python', 'SQL Rust'), evidence);
  assert.equal(score(job('Python Python', 'SQL SQL Rust Rust Python'), {
    ...evidence, resumeText: 'python python sql sql',
  }), baseline);
});

test('missing channel is not reweighted; irrelevant resume never penalizes profile', () => {
  const input = job('Python', 'SQL');
  assert.equal(score(input, { profileKeywords: ['python'] }), 70);
  assert.equal(score(input, { profileKeywords: ['python'], resumeText: 'unrelated' }), 70);
  assert.equal(score(input, { resumeText: 'Python SQL' }), 30);
});

test('frozen inputs are unchanged and repeated/batch results are deterministic', () => {
  const input = Object.freeze(job('Python', 'SQL'));
  const evidence = Object.freeze({ profileKeywords: Object.freeze(['python', 'sql']), resumeText: 'Python' });
  const before = JSON.stringify({ input, evidence });
  const expected = score(input, evidence);
  for (let i = 0; i < 50; i++) assert.equal(score(input, evidence), expected);
  assert.deepEqual(batch(Object.freeze([input, input]), evidence), [
    { jobId: 'job-1', personalizedMatchScore: expected },
    { jobId: 'job-1', personalizedMatchScore: expected },
  ]);
  assert.equal(JSON.stringify({ input, evidence }), before);
});

test('integer 0..100 across bounded combinations and extreme inputs', () => {
  for (const title of ['', 'Python', 'Python SQL', 'Rust', 'a'.repeat(100000)]) {
    for (const description of ['', 'Python SQL', 'Rust Java', 'x'.repeat(100000)]) {
      for (const profileKeywords of [[], ['python'], ['python', 'sql', 'rust']]) {
        for (const resumeText of ['', 'Python SQL Rust', 'Python '.repeat(100000)]) {
          const value = score(job(title, description), { profileKeywords, resumeText });
          assert.ok(Number.isInteger(value) && value >= 0 && value <= 100);
        }
      }
    }
  }
});

test('oversized fields are ignored whole, preserving other evidence and preventing partial tokens', () => {
  assert.equal(score(job('Python' + ' '.repeat(limits.title), 'SQL'), { profileKeywords: ['python', 'sql'] }), 18);
  assert.equal(score(job('Python', 'SQL' + ' '.repeat(limits.description)), { profileKeywords: ['python'] }), 70);
  assert.equal(score(job('Python'), { profileKeywords: ['python'], resumeText: 'Python' + ' '.repeat(limits.resume) }), 70);
  assert.equal(score(job('Python'), { profileKeywords: ['Python' + ' '.repeat(limits.keyword)] }), 0);
  assert.equal(score(job('Python'), { profileKeywords: [...Array(limits.keywords).fill('rust'), 'python'] }), 0);
  // Compatibility normalization can expand characters beyond the original bound.
  assert.equal(score(job('ffi'), { profileKeywords: ['\uFB03'.repeat(90)] }), 0);
  assert.equal(score(job('Python' + ' '.repeat(limits.title - 6)), { profileKeywords: ['python'] }), 70);
  assert.ok(Object.isFrozen(limits));
});

test('malformed optional data and forged configuration cannot add evidence or weights', () => {
  assert.equal(score(job('Python'), { profileKeywords: [null, {}, 12, 'python'], resumeText: {}, profileWeight: 1000 }), 70);
  assert.equal(score(job('Python'), { profileKeywords: 'python', resumeText: null }), 0);
});

const PRIVATE = 'PRIVATE resume secret storage/path';
function harness(options = {}) {
  let owner = options.owner ?? 'owner-a';
  const calls = { auth: 0, client: 0, profiles: [], extraction: [], writes: [], logs: [], guards: [] };
  const profileRows = options.rows ?? {
    'owner-a': { job_preferences_keywords: ['python'] },
    'owner-b': { job_preferences_keywords: ['rust'] },
  };
  const write = (...args) => { calls.writes.push(args); throw Error(PRIVATE); };
  const client = { from(table) {
    assert.equal(table, 'profiles');
    const filters = [];
    return {
      select(columns) { assert.equal(columns, 'job_preferences_keywords, experience_level'); return this; },
      eq(key, value) { filters.push([key, value]); return this; },
      update: write, insert: write, upsert: write, delete: write,
      async maybeSingle() {
        calls.profiles.push(filters);
        assert.deepEqual(filters, [['id', owner]]);
        if (options.profileThrows) throw Error(PRIVATE);
        return { data: profileRows[owner] ?? null, error: options.profileError ? { message: PRIVATE } : null };
      },
    };
  } };
  const mocks = {
    'server-only': {},
    '@/lib/auth/claims': { getClaims: async () => {
      calls.auth++;
      if (options.authThrows) throw Error(PRIVATE);
      return options.unauthenticated ? null : { sub: owner };
    } },
    '@/lib/supabase/server': { createClient: async () => {
      calls.client++;
      if (options.clientThrows) throw Error(PRIVATE);
      return client;
    } },
    '@/lib/resume/evidence/current': { currentResumeEvidence: async (...args) => {
      assert.deepEqual(args, []);
      calls.extraction.push(owner);
      if (options.extractThrows) throw Error(PRIVATE);
      const result = options.extraction ?? { status: 'success', text: owner === 'owner-a' ? 'Python ' + PRIVATE : 'Rust ' + PRIVATE,
        contentHash: 'sha256:PRIVATE', extractorVersion: 'resume-extraction-v1', pageCount: 1 };
      if (result.reason === 'authentication_unavailable') return { status: 'authentication_unavailable' };
      return result.status === 'success' ? { status: 'success', evidence: pure.deriveResumeKeywordEvidence(result.text) } : result;
    } },
    './keyword-match': pure,
  };
  Object.defineProperty(mocks, 'server-only', { get() { calls.guards.push('server-only'); return {}; } });
  const { scoreCurrentUserJobs } = compile('lib/jobs/personalized-match.ts', mocks, calls.logs);
  return { run: scoreCurrentUserJobs, calls, switchUser(value) { owner = value; } };
}

const safe = (result, calls) => {
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE|resume|storage|contentHash|keywords|owner-/);
  assert.deepEqual(calls.logs, []);
  assert.deepEqual(calls.writes, []);
};

test('authenticated batch reuses one extraction, returns only derived DTOs, and never writes shared scores', async () => {
  const h = harness();
  const inputs = Object.freeze(Array.from({ length: 50 }, (_, i) => Object.freeze({
    ...job('Python'), id: 'job-' + i, match_score: 94, matchScore: 94,
  })));
  const result = await h.run(inputs);
  assert.equal(result.status, 'success');
  assert.equal(result.scores.length, 50);
  assert.deepEqual(result.scores[0], { jobId: 'job-0', personalizedMatchScore: 100 });
  assert.equal(h.calls.extraction.length, 1);
  assert.equal(h.calls.profiles.length, 1);
  assert.deepEqual(h.calls.guards, ['server-only']);
  assert.ok(inputs.every(input => input.match_score === 94 && input.matchScore === 94));
  safe(result, h.calls);
});

for (const [name, options, expected] of [
  ['unauthenticated', { unauthenticated: true }, 'unauthenticated'],
  ['authentication exception', { authThrows: true }, 'unavailable'],
  ['empty auth subject', { owner: '' }, 'unauthenticated'],
]) test(name + ' never reads private data', async () => {
  const h = harness(options);
  const result = await h.run([job('Python')]);
  assert.deepEqual(result, { status: expected, scores: [] });
  assert.equal(h.calls.client, 0);
  assert.equal(h.calls.extraction.length, 0);
  safe(result, h.calls);
});

for (const [name, extraction] of [
  ['missing profile', { status: 'profile_missing' }],
  ['missing resume', { status: 'no_resume' }],
  ['no extractable text', { status: 'no_extractable_text' }],
  ['unsupported format', { status: 'unsupported_format' }],
  ['invalid file', { status: 'invalid_file', reason: 'invalid_path' }],
  ['unavailable extraction', { status: 'extraction_failed', reason: 'download_unavailable' }],
  ['parser timeout', { status: 'extraction_failed', reason: 'timeout' }],
  ['too large', { status: 'too_large', reason: 'bytes' }],
]) test(name + ' preserves profile-only scoring', async () => {
  const h = harness({ extraction });
  const result = await h.run([job('Python')]);
  assert.deepEqual(result, { status: 'success', scores: [{ jobId: 'job-1', personalizedMatchScore: 70 }] });
  safe(result, h.calls);
});

test('missing database profile and missing extraction return zero without breaking the batch', async () => {
  const h = harness({ rows: {}, extraction: { status: 'profile_missing' } });
  assert.deepEqual(await h.run([job('Python')]), { status: 'success', scores: [{ jobId: 'job-1', personalizedMatchScore: 0 }] });
});

for (const options of [{ profileThrows: true }, { profileError: true }, { clientThrows: true }, { rows: {} }]) {
  test('optional profile failure permits resume-only evidence: ' + JSON.stringify(options), async () => {
    const h = harness(options);
    const result = await h.run([job('Python')]);
    assert.equal(result.scores[0].personalizedMatchScore, 30);
    safe(result, h.calls);
  });
}

test('unexpected extraction failure is sanitized and preserves normal profile scoring', async () => {
  const h = harness({ extractThrows: true });
  const result = await h.run([job('Python')]);
  assert.equal(result.scores[0].personalizedMatchScore, 70);
  safe(result, h.calls);
});

for (const extraction of [
  { status: 'unauthenticated' },
  { status: 'extraction_failed', reason: 'authentication_unavailable' },
]) test('extraction authentication failure does not return private-derived scores: ' + extraction.status, async () => {
  const h = harness({ extraction });
  const result = await h.run([job('Python')]);
  assert.deepEqual(result.scores, []);
  assert.equal(result.status, extraction.status === 'unauthenticated' ? 'unauthenticated' : 'unavailable');
  safe(result, h.calls);
});

test('empty/oversized batches do no private reads or extraction', async () => {
  const h = harness();
  assert.deepEqual(await h.run([]), { status: 'success', scores: [] });
  assert.deepEqual(await h.run(Array.from({ length: 101 }, () => job('Python'))), { status: 'unavailable', scores: [] });
  assert.equal(h.calls.client, 0);
  assert.equal(h.calls.extraction.length, 0);
});

test('same helper module does not cache or leak scores across users or requests', async () => {
  const h = harness();
  const a = await h.run([job('Python')]);
  h.switchUser('owner-b');
  const b = await h.run([job('Python')]);
  h.switchUser('owner-a');
  assert.deepEqual(await h.run([job('Python')]), a);
  assert.equal(a.scores[0].personalizedMatchScore, 100);
  assert.equal(b.scores[0].personalizedMatchScore, 0);
  assert.deepEqual(h.calls.extraction, ['owner-a', 'owner-b', 'owner-a']);
  safe(a, h.calls);
  safe(b, h.calls);
});

test('server boundary is internal, with no action endpoint or client wiring', () => {
  const source = readFileSync('lib/jobs/personalized-match.ts', 'utf8');
  assert.match(source, /^import 'server-only';/);
  assert.doesNotMatch(source, /['"]use server['"]|['"]use cache['"]/);
  for (const page of ['discover', 'search', 'saved']) {
    const source = readFileSync('app/(app)/' + page + '/' + page + '-client.tsx', 'utf8');
    assert.doesNotMatch(source, /lib\/jobs\/(?:personalized-match|keyword-match|with-personalized-match)|lib\/resume\//);
  }
});

test('authenticated helper uses explicit profile experience without returning private evidence', async () => {
  const h = harness({
    rows: { 'owner-a': { job_preferences_keywords: ['python'], experience_level: 'entry' } },
    extraction: { status: 'success', text: 'Senior Python Engineer' },
  });
  const result = await h.run([job('Senior Python Engineer')]);
  assert.deepEqual(result.scores, [{ jobId: 'job-1', personalizedMatchScore: 33 }]);
  assert.equal(h.calls.extraction.length, 1); assert.equal(h.calls.profiles.length, 1);
  safe(result, h.calls);
});

test('unrecognized profile level falls back to explicit resume evidence', async () => {
  const h = harness({
    rows: { 'owner-a': { job_preferences_keywords: ['python'], experience_level: 'not-a-level' } },
    extraction: { status: 'success', text: 'Senior Python Engineer' },
  });
  assert.equal((await h.run([job('Senior Python Engineer')])).scores[0].personalizedMatchScore, 100);
});
