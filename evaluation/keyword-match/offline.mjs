import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import ts from 'typescript';
import { syntheticPDF } from '../../tests/fixtures/resume/synthetic-pdf.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const OWNER = '00000000-0000-4000-8000-000000000001'; // synthetic, never used against a service
const SOURCE_FILES = new Set([
  'evaluation/keyword-match/baseline-v1.ts', 'lib/jobs/keyword-match.ts', 'lib/jobs/personalized-match.ts', 'lib/jobs/with-personalized-match.ts',
  'lib/jobs/search-params.ts', 'lib/jobs/discover-params.ts', 'lib/jobs/saved-params.ts',
  'lib/supabase/discover.ts', 'lib/supabase/search.ts', 'lib/supabase/saved.ts',
  'lib/resume/extract.ts', 'lib/resume/storage.ts', 'lib/resume/parser.ts',
  'lib/resume/evidence/snapshot.ts', 'lib/resume/evidence/types.ts',
  'lib/resume/identity.ts', 'lib/resume/normalize.ts', 'lib/resume/limits.ts',
]);
const denied = () => { throw Error('Offline evaluation denied external capability'); };
// Closed import allowlist: the actual auth/client modules, environment files, SDKs and providers cannot load.
export function loadOffline(file, mocks = {}, cache = new Map(), metrics = { parserMs: [], extractionsMs: [] }) {
  const relative = file.replaceAll('\\', '/');
  assert.ok(SOURCE_FILES.has(relative), 'Denied source: ' + relative);
  if (cache.has(relative)) return cache.get(relative).exports;
  const filename = path.join(ROOT, relative), loadedModule = { exports: {} };
  cache.set(relative, loadedModule);
  const nativeRequire = createRequire(filename);
  const localRequire = name => {
    if (Object.hasOwn(mocks, name)) return mocks[name];
    if (name === 'server-only') return {};
    if (name === 'node:path' || name === 'node:crypto') return nativeRequire(name);
    if (name === 'node:child_process' && relative === 'lib/resume/parser.ts') return { spawn: (exe, args, options) => {
      assert.equal(exe, process.execPath);
      assert.equal(args[0], '--max-old-space-size=128');
      assert.equal(path.resolve(args[1]), path.join(ROOT, 'lib/resume/parser-process.mjs'));
      // Preserve all production arguments/environment/deadlines; add the existing test network guard.
      return spawn(exe, ['--import', pathToFileURL(path.join(ROOT,
        'tests/fixtures/resume/no-network-preload.mjs')).href, ...args], options);
    } };
    if (name === './parser-protocol.mjs' && relative === 'lib/resume/limits.ts') return nativeRequire(name);
    const base = name.startsWith('@/') ? name.slice(2)
      : name.startsWith('.') ? path.posix.normalize(path.posix.join(path.posix.dirname(relative), name)) : '';
    if (base) return loadOffline(base + '.ts', mocks, cache, metrics);
    throw Error('Denied import: ' + name);
  };
  const { outputText } = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  new Function('require', 'module', 'exports', 'fetch', 'console', 'process', outputText)(
    localRequire, loadedModule, loadedModule.exports, denied,
    { log: denied, warn: denied, error: denied, info: denied, debug: denied },
    relative === 'lib/resume/parser.ts'
      ? { execPath: process.execPath, platform: process.platform, env: { SystemRoot: process.env.SystemRoot }, cwd: () => ROOT }
      : undefined,
  );
  const timed = (name, samples) => {
    const original = loadedModule.exports[name];
    loadedModule.exports[name] = async (...args) => {
      const start = performance.now();
      try {
        const result = await original(...args);
        if (name === 'extractCurrentUserResume') metrics.extractionStatuses.push(result.status);
        return result;
      } finally { samples.push(performance.now() - start); }
    };
  };
  if (relative === 'lib/resume/parser.ts') timed('parsePDF', metrics.parserMs);
  if (relative === 'lib/resume/extract.ts') timed('extractCurrentUserResume', metrics.extractionsMs);
  return loadedModule.exports;
}

export const workload = Object.freeze({
  profileKeywords: Object.freeze(['React', 'TypeScript', 'Next.js', 'testing']),
  resumeText: 'Frontend developer React TypeScript Next.js testing accessible interfaces performance collaboration',
  title: 'Frontend React TypeScript Developer',
  description: 'Build accessible interfaces with React TypeScript and Next.js. Improve testing and performance through collaboration.',
});
export const jobs = count => Array.from({ length: count }, (_, i) => ({
  id: 'synthetic-' + String(i).padStart(3, '0'), title: workload.title, description: workload.description,
  company: 'Synthetic Company', created_at: '2026-01-01', source: 'curated', match_score: 99,
}));

// Real loaders/helper/extractor with only auth, DB rows, and Storage transport replaced.
// Query mock is a timing fixture, not a substitute for the 3B query/RLS correctness tests.
export function createHarness(mode = 'text', count = 50) {
  assert.ok(['text', 'profile-only', 'unavailable', 'pdf'].includes(mode));
  const metrics = { parserMs: [], extractionsMs: [], extractionStatuses: [], helperJobs: [], auth: 0, queries: 0, downloads: 0, writes: 0 };
  const rows = jobs(count), bytes = syntheticPDF([workload.resumeText]);
  const db = {
    from(table) {
      assert.ok(['profiles', 'jobs', 'job_actions'].includes(table));
      let columns = '', head = false, from = 0, to = count - 1;
      const builder = {
        select(value, options = {}) { columns = value; head = options.head ?? false; return this; },
        eq() { return this; }, is() { return this; }, in() { return this; },
        order() { return this; },
        limit(value) { to = value - 1; return this; },
        range(start, end) { from = start; to = end; return this; },
        maybeSingle: async () => {
          assert.equal(table, 'profiles'); metrics.queries++;
          return { data: columns === 'job_preferences_keywords, experience_level'
            ? { job_preferences_keywords: [...workload.profileKeywords] }
            : { resume_storage_path: OWNER + '/synthetic.pdf' }, error: null };
        },
        then(resolve, reject) {
          metrics.queries++;
          const page = rows.slice(from, to + 1);
          return Promise.resolve({ count, error: null, data: head ? null :
            table === 'job_actions' ? page.map(job => ({ job, created_at: '2026-01-01' })) : page }).then(resolve, reject);
        },
      };
      for (const method of ['insert', 'update', 'upsert', 'delete']) builder[method] = () => { metrics.writes++; return denied(); };
      return builder;
    },
    storage: { from(bucket) {
      assert.equal(bucket, 'resumes');
      return {
        async info(ownedPath) { return { error: null, data: { id: 'synthetic-object', version: 'synthetic-version', name: ownedPath, bucketId: 'resumes', size: bytes.length } }; },
        download(ownedPath, options) {
        assert.deepEqual(options, { versionId: 'synthetic-version' });
        assert.equal(ownedPath, OWNER + '/synthetic.pdf'); metrics.downloads++;
        return { asStream: async () => ({ error: null, data: new ReadableStream({
          start(controller) { controller.enqueue(bytes); controller.close(); },
        }) }) };
      } };
    } },
  };
  const mocks = {
    '@/lib/auth/claims': { getClaims: async () => { metrics.auth++; return { sub: OWNER }; } },
    '@/lib/supabase/server': { createClient: async () => db },
  };
  // Mock the new evidence boundary without permitting the backend driver or credentials.
  // PDF mode still exercises the real exact-generation extractor using synthetic transport.
  mocks['@/lib/resume/evidence/current'] = {
    currentResumeEvidence: async () => {
      const start = performance.now();
      const result = mode === 'pdf'
        ? await loadOffline('lib/resume/extract.ts', mocks, cache, metrics).extractCurrentUserResume()
        : mode === 'text' ? { status: 'success', text: workload.resumeText }
        : { status: 'unavailable' };
      if (mode !== 'pdf') metrics.extractionsMs.push(performance.now() - start);
      return result.status === 'success'
        ? { status: 'success', evidence: loadOffline('lib/jobs/keyword-match.ts', mocks, cache, metrics).deriveResumeKeywordEvidence(result.text) }
        : result;
    },
  };
  const cache = new Map();
  const helper = loadOffline('lib/jobs/personalized-match.ts', mocks, cache, metrics).scoreCurrentUserJobs;
  mocks['@/lib/jobs/personalized-match'] = { scoreCurrentUserJobs: batch => {
    metrics.helperJobs.push(batch.length); return helper(batch);
  } };
  return {
    metrics, rows, db,
    helper: () => mocks['@/lib/jobs/personalized-match'].scoreCurrentUserJobs(rows),
    discover: () => loadOffline('lib/supabase/discover.ts', mocks, cache, metrics).getDiscoverJobs(),
    search: () => loadOffline('lib/supabase/search.ts', mocks, cache, metrics).getSearchJobs(
      loadOffline('lib/jobs/search-params.ts', mocks, cache, metrics).parseSearchParams({})),
    saved: () => loadOffline('lib/supabase/saved.ts', mocks, cache, metrics).getSavedJobs(),
    // Compile outside the measured interval without invoking a loader or accessing private data.
    prepare() {
      for (const file of ['lib/supabase/discover.ts', 'lib/supabase/search.ts', 'lib/supabase/saved.ts']) {
        loadOffline(file, mocks, cache, metrics);
      }
    },
  };
}
