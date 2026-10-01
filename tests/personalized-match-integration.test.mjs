import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import ts from 'typescript';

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
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  });
  new Function('require', 'module', 'exports', outputText)(localRequire, loadedModule, loadedModule.exports);
  return loadedModule.exports;
}
const { parseSearchParams } = loadTs('lib/jobs/search-params.ts');
const { parseSavedParams, savedHref } = loadTs('lib/jobs/saved-params.ts');
const SECRET = 'PRIVATE_RESUME_STORAGE_URL';
const row = (index, extra = {}) => ({
  id: String(index).padStart(3, '0'), title: 'Python', company: 'Company ' + String(index).padStart(3, '0'),
  description: 'SQL', location: 'Remote', work_mode: 'remote', source: 'curated',
  created_by_user_id: null, match_score: 99, created_at: '2026-01-01', ...extra,
});
const rows = count => Array.from({ length: count }, (_, i) => row(i));
const actions = jobs => jobs.map(job => ({
  job_id: job.id, user_id: 'owner', action: 'saved', created_at: '2026-01-01', job,
}));

function harness({ jobs = rows(45), saved = actions(jobs), owner = 'owner', scoreStatus = 'success',
  scoreThrows = false, failQuery, realScoring = false, extraction, keywords = ['python'] } = {}) {
  const calls = { queries: [], scoring: [], extractions: 0, writes: [], profiles: 0 };
  const visible = job => job && (!job.created_by_user_id || job.created_by_user_id === owner);
  const db = { from(table) {
    if (table === 'profiles') return {
      select(columns) { assert.equal(columns, 'job_preferences_keywords, experience_level'); return this; },
      eq(key, value) { assert.equal(key, 'id'); assert.equal(value, owner); return this; },
      async maybeSingle() { calls.profiles++; return { data: { job_preferences_keywords: keywords }, error: null }; },
    };
    assert.ok(['jobs', 'job_actions'].includes(table));
    const query = { table, ops: [], head: false };
    calls.queries.push(query);
    const builder = {
      select(columns, options = {}) { query.head = options.head ?? false; query.ops.push(['select', columns, options]); return this; },
      then(resolve, reject) {
        if (failQuery === 'throw') return Promise.reject(Error(SECRET)).then(resolve, reject);
        let selected = table === 'jobs' ? jobs.filter(visible) : saved.filter(action => visible(action.job));
        const value = (item, key) => key.startsWith('job(') ? item.job[key.slice(4, -1)] : item[key];
        for (const [op, key, arg] of query.ops) {
          if (op === 'eq' && key !== 'discover_actions.user_id') selected = selected.filter(item => item[key] === arg);
          if (op === 'is') selected = selected.filter(item => !item.actionedBy?.includes(owner));
          if (op === 'in') selected = selected.filter(item => arg.includes(item[key]));
        }
        const total = selected.length;
        const orders = query.ops.filter(op => op[0] === 'order');
        selected = [...selected].sort((a, b) => {
          for (const [, key, options] of orders) {
            const comparison = String(value(a, key)).localeCompare(String(value(b, key)));
            if (comparison) return options.ascending ? comparison : -comparison;
          }
          return 0;
        });
        for (const [op, a, b] of query.ops) {
          if (op === 'range') selected = selected.slice(a, b + 1);
          if (op === 'limit') selected = selected.slice(0, a);
        }
        const error = failQuery === 'all' || failQuery === (query.head ? 'count' : 'rows') ? { message: SECRET } : null;
        return Promise.resolve({ data: query.head ? null : selected, count: total, error }).then(resolve, reject);
      },
    };
    for (const method of ['eq', 'is', 'in', 'filter', 'gte', 'lte', 'order', 'range', 'limit']) {
      builder[method] = (...args) => { query.ops.push([method, ...args]); return builder; };
    }
    for (const method of ['insert', 'update', 'upsert', 'delete']) {
      builder[method] = (...args) => { calls.writes.push([method, ...args]); throw Error('No writes permitted'); };
    }
    return builder;
  } };
  const mocks = {
    'server-only': {},
    '@/lib/auth/claims': { getClaims: async () => owner ? { sub: owner } : null },
    '@/lib/supabase/server': { createClient: async () => db },
    '@/lib/resume/evidence/current': { currentResumeEvidence: async () => {
      calls.extractions++;
      const result = extraction ?? { status: 'success', text: 'Python SQL ' + SECRET };
      return result.status === 'success' ? { status: 'success', evidence: loadTs('lib/jobs/keyword-match.ts').deriveResumeKeywordEvidence(result.text) } : result;
    } },
  };
  if (!realScoring) mocks['@/lib/jobs/personalized-match'] = { scoreCurrentUserJobs: async batch => {
    calls.scoring.push(batch);
    assert.ok(batch.length <= 100);
    if (scoreThrows) throw Error(SECRET);
    return { status: scoreStatus, scores: scoreStatus === 'success'
      ? [...batch].reverse().map(job => ({ jobId: job.id, personalizedMatchScore: Number(job.id) % 101, text: SECRET, resumeStoragePath: SECRET })) : [] };
  } };
  const cache = new Map();
  return {
    calls, mocks,
    discover: loadTs('lib/supabase/discover.ts', mocks, cache).getDiscoverJobs,
    search: loadTs('lib/supabase/search.ts', mocks, cache).getSearchJobs,
    saved: loadTs('lib/supabase/saved.ts', mocks, cache).getSavedJobs,
  };
}

const assertClean = (result, calls) => {
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE_RESUME|matchScore|match_score|resumeText|resumeStoragePath/);
  assert.deepEqual(calls.writes, []);
};
const invoke = (h, kind) => kind === 'discover' ? h.discover({ workMode: 'remote' })
  : kind === 'search' ? h.search(parseSearchParams({ page: '2' })) : h.saved(parseSavedParams({ page: '2' }));

test('Discover scores only the filtered, unacted 50-job batch once and merges reversed scores by ID', async () => {
  const jobs = [...rows(60), row(70, { work_mode: 'onsite' }), row(71, { actionedBy: ['owner'] }),
    row(72, { created_by_user_id: 'victim' })];
  const h = harness({ jobs });
  const result = await h.discover({ workMode: 'remote' });
  assert.equal(result.jobs.length, 50);
  assert.equal(h.calls.scoring.length, 1);
  assert.deepEqual(h.calls.scoring[0].map(job => job.id), result.jobs.map(job => job.id));
  assert.equal(result.jobs[0].id, '059');
  for (const job of result.jobs) assert.equal(job.personalizedMatchScore, Number(job.id));
  assert.ok(result.jobs.every(job => Number(job.id) < 60));
  assert.deepEqual(h.calls.queries[0].ops.filter(op => op[0] === 'order').map(op => op[1]), ['created_at', 'id']);
  assertClean(result, h.calls);
});

test('Search scores only its current 20-job page without changing count/order/pagination', async () => {
  const h = harness();
  const result = await h.search(parseSearchParams({ page: '2' }));
  assert.equal(result.count, 45); assert.equal(result.page, 2); assert.equal(result.totalPages, 3);
  assert.deepEqual(result.jobs.map(job => job.id), rows(45).reverse().slice(20, 40).map(job => job.id));
  assert.equal(h.calls.scoring.length, 1); assert.equal(h.calls.scoring[0].length, 20);
  for (const job of result.jobs) assert.equal(job.personalizedMatchScore, Number(job.id));
  assert.deepEqual(h.calls.queries[1].ops.at(-1), ['range', 20, 39]);
  assertClean(result, h.calls);
});

for (const kind of ['discover', 'search', 'saved']) {
  for (const options of [{ scoreStatus: 'unavailable' }, { scoreStatus: 'unauthenticated' }, { scoreThrows: true }]) {
    test(kind + ' preserves browsing without shared fallback: ' + JSON.stringify(options), async () => {
      const h = harness(options);
      const result = await invoke(h, kind);
      assert.equal(result.error, null); assert.ok(result.jobs.length);
      assert.ok(result.jobs.every(job => job.personalizedMatchScore === undefined));
      assert.equal(h.calls.scoring.length, 1);
      assertClean(result, h.calls);
    });
  }
  for (const options of [{ owner: null }, { jobs: [] }, { failQuery: 'all' }, { failQuery: 'throw' }]) {
    test(kind + ' does not score unauthenticated, empty, or failed loads: ' + JSON.stringify(options), async () => {
      const h = harness(options);
      const result = await invoke(h, kind);
      assert.equal(result.jobs.length, 0);
      assert.equal(h.calls.scoring.length, 0);
      assertClean(result, h.calls);
    });
  }
  test(kind + ' uses real 3A helper with one extraction and safe client fields', async () => {
    const h = harness({ realScoring: true });
    const result = await invoke(h, kind);
    assert.equal(h.calls.extractions, 1); assert.equal(h.calls.profiles, 1);
    assert.ok(result.jobs.every(job => job.personalizedMatchScore === 100));
    assertClean(result, h.calls);
  });
  for (const extraction of [{ status: 'no_resume' }, { status: 'no_extractable_text' },
    { status: 'extraction_failed', reason: 'timeout' }]) {
    test(kind + ' keeps real profile scores when resume is ' + extraction.status, async () => {
      const h = harness({ realScoring: true, extraction });
      const result = await invoke(h, kind);
      assert.equal(h.calls.extractions, 1);
      assert.ok(result.jobs.every(job => job.personalizedMatchScore === 70));
      assertClean(result, h.calls);
    });
  }
}

test('Saved paginates all 125 jobs without silent truncation, in stable saved-date order', async () => {
  const jobs = rows(125), seen = [];
  for (let page = 1; page <= 7; page++) {
    const h = harness({ jobs });
    const result = await h.saved(parseSavedParams({ page: String(page) }));
    assert.equal(result.count, 125); assert.equal(result.totalPages, 7); assert.equal(result.page, page);
    assert.equal(result.jobs.length, page === 7 ? 5 : 20);
    assert.equal(h.calls.scoring.length, 1);
    assert.deepEqual(h.calls.scoring[0].map(job => job.id), result.jobs.map(job => job.id));
    assert.deepEqual(h.calls.queries[1].ops.filter(op => op[0] === 'order'), [
      ['order', 'created_at', { ascending: false }], ['order', 'job_id', { ascending: false }],
    ]);
    seen.push(...result.jobs.map(job => job.id));
    assertClean(result, h.calls);
  }
  assert.deepEqual(seen, [...jobs].reverse().map(job => job.id));
  assert.equal(new Set(seen).size, 125);
});

test('Saved excludes other-user actions, passed actions, inaccessible/deleted jobs before count', async () => {
  const jobs = rows(5), saved = actions(jobs);
  saved[1].user_id = 'victim';
  saved[2].action = 'passed';
  saved[3].job = { ...saved[3].job, created_by_user_id: 'victim' };
  saved[4].job = null;
  const h = harness({ jobs, saved });
  const result = await h.saved();
  assert.equal(result.count, 1); assert.deepEqual(result.jobs.map(job => job.id), ['000']);
  assert.match(h.calls.queries[0].ops[0][1], /job:jobs!inner/);
  assert.ok(h.calls.queries.every(query => query.ops.some(op => op[0] === 'eq' && op[1] === 'user_id' && op[2] === 'owner')));
});

for (const sort of ['dateSaved', 'company', 'title']) for (const direction of ['asc', 'desc']) {
  test('Saved globally orders before paging: ' + sort + ' ' + direction, async () => {
    const jobs = rows(45).map((job, i) => ({ ...job, title: 'Title ' + String(44 - i).padStart(3, '0') }));
    const saved = actions(jobs).map((action, i) => ({ ...action, created_at: new Date(Date.UTC(2026, 0, i + 1)).toISOString() }));
    const h = harness({ jobs, saved });
    const result = await h.saved(parseSavedParams({ sort, direction, page: '2' }));
    const field = sort === 'dateSaved' ? 'created_at' : sort;
    const expected = [...saved].sort((a, b) => {
      const left = sort === 'dateSaved' ? a[field] : a.job[field];
      const right = sort === 'dateSaved' ? b[field] : b.job[field];
      return left.localeCompare(right) * (direction === 'asc' ? 1 : -1);
    }).slice(20, 40).map(action => action.job_id);
    assert.deepEqual(result.jobs.map(job => job.id), expected);
  });
}

test('Saved out-of-range page clamps; row failure remains sanitized', async () => {
  const h = harness();
  const result = await h.saved(parseSavedParams({ page: '999' }));
  assert.equal(result.page, 3); assert.equal(result.jobs.length, 5);
  assert.equal(h.calls.scoring[0].length, 5);
  const failed = harness({ failQuery: 'rows' });
  assert.equal((await failed.saved()).jobs.length, 0);
  assert.equal(failed.calls.scoring.length, 0);
});

test('Saved URL defaults, validation, roundtrip, and query allowlist', () => {
  assert.equal(savedHref(parseSavedParams({})), '/saved');
  for (const page of ['0', '-1', '1.2', 'Infinity', ['2'], '999999999999999']) assert.equal(parseSavedParams({ page }).page, 1);
  const state = parseSavedParams({ page: '3', sort: 'company', direction: 'asc', user_id: 'victim', match_score: '100' });
  assert.deepEqual(parseSavedParams(Object.fromEntries(new URL(savedHref(state), 'https://example.test').searchParams)), state);
  assert.doesNotMatch(savedHref(state), /victim|match_score/);
  assert.deepEqual(parseSavedParams({ sort: 'job(secret)', direction: 'invalid' }), { page: 1, sort: 'dateSaved', direction: 'desc' });
});

test('Saved real Supabase transport uses inner join, exact count, root related-column ordering and page bounds', async () => {
  const { createClient } = await import('@supabase/supabase-js');
  const requests = [];
  const db = createClient('https://example.supabase.co', 'test-key', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (input, init) => {
      requests.push({ url: new URL(String(input)), init });
      return new Response(init.method === 'HEAD' ? null : JSON.stringify([{ created_at: '2026-01-01', job: row(1) }]), {
        status: 200, headers: { 'Content-Type': 'application/json', 'Content-Range': '20-20/45' },
      });
    } },
  });
  const calls = [];
  const getSavedJobs = loadTs('lib/supabase/saved.ts', {
    'server-only': {}, '@/lib/supabase/server': { createClient: async () => db },
    '@/lib/auth/claims': { getClaims: async () => ({ sub: 'owner' }) },
    '@/lib/jobs/personalized-match': { scoreCurrentUserJobs: async jobs => {
      calls.push(jobs); return { status: 'unavailable', scores: [] };
    } },
  }).getSavedJobs;
  await getSavedJobs(parseSavedParams({ page: '2', sort: 'company', direction: 'asc' }));
  assert.equal(requests.length, 2); assert.equal(calls.length, 1);
  assert.equal(requests[0].init.method, 'HEAD');
  for (const { url, init } of requests) {
    assert.equal(url.searchParams.get('select'), 'created_at,job:jobs!inner(*)');
    assert.equal(url.searchParams.get('user_id'), 'eq.owner');
    assert.equal(url.searchParams.get('action'), 'eq.saved');
    assert.match(new Headers(init.headers).get('prefer'), /count=exact/);
  }
  assert.equal(requests[1].url.searchParams.get('order'), 'job(company).asc,job_id.desc');
  assert.equal(requests[1].url.searchParams.get('offset'), '20');
  assert.equal(requests[1].url.searchParams.get('limit'), '20');
});

test('score adapter ignores malformed/absent scores and never leaks extra private result fields', async () => {
  const jobs = rows(7).map(job => Object.freeze({ ...job, matchScore: 99 }));
  const adapter = loadTs('lib/jobs/with-personalized-match.ts', {
    'server-only': {}, '@/lib/jobs/personalized-match': { scoreCurrentUserJobs: async () => ({
      status: 'success', text: SECRET, scores: [-1, 101, 2.5, NaN, null, 0, 100].map((score, i) => ({
        jobId: jobs[i].id, personalizedMatchScore: score, text: SECRET,
      })),
    }) },
  }).withPersonalizedMatch;
  const result = await adapter(Object.freeze(jobs));
  assert.deepEqual(result.map(job => job.personalizedMatchScore), [undefined, undefined, undefined, undefined, undefined, 0, 100]);
  // DB-shaped fixtures retain match_score; real loaders map/allowlist before the adapter.
  assert.ok(result.every(job => !Object.hasOwn(job, 'matchScore')));
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE_RESUME/);
  assert.ok(jobs.every(job => job.matchScore === 99));
});

function nodes(tree) {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  return tree?.props ? [tree, ...nodes(tree.props.children)] : [];
}
function hooks() {
  let index = 0;
  const slots = [], tasks = [];
  return {
    reset() { index = 0; },
    useState(initial) { const key = index++; if (!(key in slots)) slots[key] = typeof initial === 'function' ? initial() : initial;
      return [slots[key], value => { slots[key] = typeof value === 'function' ? value(slots[key]) : value; }]; },
    useRef(initial) { const key = index++; return slots[key] ??= { current: initial }; },
    useMemo: fn => fn(), useCallback: fn => fn, useEffect() {},
    useTransition: () => [false, fn => tasks.push(Promise.resolve(fn()))],
    async flush() { await Promise.all(tasks.splice(0)); },
  };
}
const uiMocks = {
  'next/link': 'a', 'lucide-react': {}, '@/components/ui/job-card': { JobCard: 'job-card' },
  '@/components/ui/company-avatar': { CompanyAvatar: 'avatar' }, '@/components/ui/button': { Button: 'button' },
  '@/components/ui/badge': { Badge: 'badge' },
};
for (const value of [0, 53, 100, undefined, null, -1, 101, 3.5, NaN, Infinity]) {
  test('JobCard shows only valid personalized integer scores: ' + value, () => {
    const { JobCard } = loadTs('components/ui/job-card.tsx', {
      './company-avatar': { CompanyAvatar: 'avatar' }, './badge': { Badge: 'badge' },
      './card': { Card: 'card', CardContent: 'content' }, '@/lib/utils': { cn: () => '' },
    });
    const tree = JobCard({ ...row(1), jobType: null, workMode: null, experienceLevel: null,
      postedAt: null, matchScore: 99, personalizedMatchScore: value });
    const text = JSON.stringify(tree);
    if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100) {
      assert.match(text, /Keyword match/); assert.match(text, new RegExp('children":\\[' + value + ',"/100"'));
    } else assert.doesNotMatch(text, /Keyword match|\/100/);
    assert.doesNotMatch(text, /99%|probability|guarantee/);
  });
}

test('Discover current and preview cards use personalized fields, never shared demo fields', () => {
  const h = hooks();
  const Client = loadTs('app/(app)/discover/discover-client.tsx', {
    ...uiMocks, react: h, 'next/navigation': { useRouter: () => ({ push() {} }) },
    '@/lib/actions/discover': { saveJobAction() {} },
  }).default;
  const render = score => {
    h.reset();
    return Client({ initialJobs: [{ ...row(1), matchScore: 99, personalizedMatchScore: 0 },
      { ...row(2), matchScore: 99, personalizedMatchScore: score }], initialError: null, initialActionedIds: [], initialSavedCount: 0 });
  };
  const first = nodes(render(70)).find(node => node.type === 'job-card');
  assert.equal(first.props.personalizedMatchScore, 0); assert.equal(first.props.matchScore, undefined);
  const preview = value => {
    const node = nodes(render(value)).find(node => typeof node.type === 'function' && node.type.name === 'PersonalizedMatchBadge');
    assert.ok(node);
    assert.equal(node.props.score, value);
    return node.type(node.props);
  };
  assert.match(JSON.stringify(preview(70)), /Keyword match/);
  for (const value of [undefined, null, NaN, -1, 101, 1.5]) assert.equal(preview(value), null);
});

test('Saved UI navigation preserves sort, resets page on sort, and refreshes after unsave', async () => {
  const h = hooks(), navigations = [], removed = [];
  let refreshes = 0;
  const Client = loadTs('app/(app)/saved/saved-client.tsx', {
    ...uiMocks, react: h, 'next/navigation': { useRouter: () => ({
      push: href => navigations.push(href), refresh: () => refreshes++,
    }) },
    '@/lib/actions/discover': { unsaveJobAction: async id => { removed.push(id); return { success: true }; } },
  }).default;
  const props = { initialJobs: [{ ...row(1), personalizedMatchScore: 70 }], initialError: null,
    state: { page: 2, sort: 'company', direction: 'asc' }, count: 45, totalPages: 3 };
  const render = () => { h.reset(); return Client(props); };
  nodes(render()).find(node => node.props.children === 'Next').props.onClick();
  nodes(render()).find(node => node.type === 'button' && JSON.stringify(node.props.children).includes('Title')).props.onClick();
  await h.flush();
  assert.deepEqual(navigations, ['/saved?page=3&sort=company&direction=asc', '/saved?sort=title']);
  nodes(render()).find(node => node.props.title === 'Unsave').props.onClick();
  await h.flush();
  assert.deepEqual(removed, ['001']); assert.equal(refreshes, 1);
  assert.equal(nodes(render()).filter(node => node.type === 'job-card').length, 0);
});

test('Saved server page clamps URL after last-page removal and keys refreshed membership', async () => {
  let result = { jobs: [{ id: '001' }], error: null, count: 21, page: 2, totalPages: 2 };
  const Page = loadTs('app/(app)/saved/page.tsx', {
    '@/lib/supabase/saved': { getSavedJobs: async () => result },
    './saved-client': 'saved-client',
    'next/navigation': { redirect: href => { throw Error('REDIRECT ' + href); } },
  }).default;
  const input = { searchParams: Promise.resolve({ page: '2', sort: 'title' }) };
  const first = await Page(input);
  result = { ...result, jobs: [{ id: '002' }], count: 22 };
  assert.notEqual((await Page(input)).key, first.key);
  result = { ...result, page: 1, count: 20 };
  await assert.rejects(Page(input), /REDIRECT \/saved\?sort=title/);
});

test('client module graph cannot import scorer, batch helper, adapter, or resume extraction', () => {
  const sources = ['app', 'components'].flatMap(root => readdirSync(root, { recursive: true })
    .filter(file => /\.tsx?$/.test(file)).map(file => path.join(root, file)));
  const forbidden = /lib[\\/]jobs[\\/](keyword-match|personalized-match|with-personalized-match)|lib[\\/]resume[\\/]/;
  function visit(file, seen = new Set()) {
    const full = path.resolve(file);
    if (seen.has(full)) return;
    seen.add(full);
    assert.doesNotMatch(full, forbidden);
    const source = readFileSync(full, 'utf8');
    // Server Actions are serialized references, not client implementation imports.
    if (/^['"]use server['"]/.test(source)) return;
    const ast = ts.createSourceFile(full, source, ts.ScriptTarget.Latest, true);
    for (const node of ast.statements) {
      if (!ts.isImportDeclaration(node) || node.importClause?.isTypeOnly) continue;
      const name = node.moduleSpecifier.text;
      if (!name.startsWith('@/') && !name.startsWith('.')) continue;
      const base = name.startsWith('@/') ? path.resolve(name.slice(2)) : path.resolve(path.dirname(full), name);
      const resolved = [base + '.ts', base + '.tsx', path.join(base, 'index.ts')].find(existsSync);
      if (resolved) visit(resolved, seen);
    }
  }
  for (const file of sources) if (/^['"]use client['"]/.test(readFileSync(file, 'utf8'))) visit(file);
});
