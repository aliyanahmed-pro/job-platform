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

const { parseSearchParams: parse, serializeSearchState: serialize, searchHref, changeSearchFilters,
  pagination, literalPattern, textSearchExpression } = loadTs('lib/jobs/search-params.ts');

test('defaults omit all query parameters', () => {
  assert.deepEqual(parse({}), { q: '', location: '', company: '', jobType: [], workMode: [],
    experience: [], salaryMin: undefined, salaryMax: undefined, postedWithin: '', page: 1 });
  assert.equal(serialize(parse({})), '');
  assert.equal(searchHref(parse({})), '/search');
});
for (const page of ['', '0', '-1', '1.2', 'abc', '1e2', 'Infinity', '9999999999999999', ['2', '3']]) {
  test('invalid page defaults to 1: ' + JSON.stringify(page), () => assert.equal(parse({ page }).page, 1));
}
test('enum allowlists handle comma lists, repeated keys, invalid values and duplicates', () => {
  const result = parse({ jobType: ['contract,internship', 'full_time,part_time,invalid,contract'],
    workMode: 'remote,hybrid,onsite,bogus', experience: 'entry,mid,senior,lead,admin' });
  assert.deepEqual(result.jobType, ['full_time', 'part_time', 'contract', 'internship']);
  assert.deepEqual(result.workMode, ['remote', 'hybrid', 'onsite']);
  assert.deepEqual(result.experience, ['entry', 'mid', 'senior', 'lead']);
  const invalid = parse({ jobType: 'FULL_TIME', workMode: 'remote).or(id.gt.0)', experience: 'expert' });
  assert.deepEqual([invalid.jobType, invalid.workMode, invalid.experience], [[], [], []]);
});
test('postedWithin accepts only supported durations', () => {
  for (const value of ['24h', '7d', '30d']) assert.equal(parse({ postedWithin: value }).postedWithin, value);
  for (const value of ['any', '-1', '7', '365d', ['7d', '30d']]) assert.equal(parse({ postedWithin: value }).postedWithin, '');
});
test('salary validates non-negative signed DB integers; reversed bounds remain restrictive', () => {
  for (const value of ['0', '100000', '2147483647']) {
    assert.equal(parse({ salaryMin: value }).salaryMin, Number(value));
    assert.equal(parse({ salaryMax: value }).salaryMax, Number(value));
  }
  for (const value of ['', '-1', '1.2', '1e3', ' 2 ', 'NaN', 'Infinity', '2147483648', '0).or(id.gt.0)', ['1', '2']]) {
    assert.equal(parse({ salaryMin: value }).salaryMin, undefined);
    assert.equal(parse({ salaryMax: value }).salaryMax, undefined);
  }
  assert.equal(parse({ salaryMin: '20', salaryMax: '10' }).salaryMin, 20);
});
test('URL roundtrip, filter resets, pagination preservation and clear', () => {
  const state = parse({ q: 'Engineer, (C++) 100%_ *', location: 'New York', company: 'A&B',
    workMode: 'remote,hybrid', jobType: 'contract', experience: 'mid', salaryMin: '0',
    salaryMax: '100000', postedWithin: '7d', page: '3' });
  assert.deepEqual(parse(Object.fromEntries(new URLSearchParams(serialize(state)))), state);
  for (const change of [{ q: 'new' }, { location: '' }, { company: 'B' }, { salaryMin: undefined },
    { salaryMax: 200000 }, { workMode: [] }, { jobType: [] }, { experience: [] }, { postedWithin: '' }]) {
    assert.equal(changeSearchFilters(state, change).page, 1);
  }
  assert.deepEqual(parse(Object.fromEntries(new URLSearchParams(serialize({ ...state, page: 2 })))),
    { ...state, page: 2 });
  assert.equal(serialize(parse({})), '');
});
test('unknown ownership/source params never enter state or serialization', () => {
  const result = parse({ user_id: 'victim', created_by_user_id: 'victim', source: 'curated', order: 'posted_at', page: '2' });
  assert.equal(serialize(result), 'page=2');
});
test('text normalization bounds length and removes controls', () => {
  assert.equal(parse({ q: ' a\u0000b\nc ' }).q, 'a b c');
  assert.equal(parse({ q: 'a'.repeat(1000) }).q.length, 200);
  assert.equal(parse({ q: ['a', 'b'] }).q, '');
});

// Decode the PostgREST quoted-value grammar, independently of the encoder.
function decodeExpression(expression) {
  const matcher = /(title|company|location|description)\.imatch\."((?:\\.|[^"\\])*)"(,|$)/gy;
  const parts = [];
  let consumed = 0;
  for (const match of expression.matchAll(matcher)) {
    parts.push([match[1], match[2].replace(/\\(.)/g, '$1')]);
    consumed += match[0].length;
  }
  assert.equal(consumed, expression.length, 'no extra PostgREST operators outside quoted values');
  assert.deepEqual(parts.map(([field]) => field), ['title', 'company', 'location', 'description']);
  return parts;
}
for (const value of ['Acme, Inc', 'Engineer (C++)', '100%_remote', '*', 'a.b? [x] {2} ^$ |',
  'x",created_by_user_id.not.is.null,or(title.ilike.*)', 'x),source.eq.curated', 'C:\\jobs\\"quoted"']) {
  test('literal and PostgREST syntax safety: ' + value, () => {
    const parts = decodeExpression(textSearchExpression(value));
    for (const [, pattern] of parts) {
      assert.equal(pattern, literalPattern(value));
      const regex = new RegExp(pattern, 'i');
      assert.ok(regex.test('prefix ' + value + ' suffix'));
      assert.ok(!regex.test('unrelated vacancy'));
    }
    assert.equal(new RegExp(literalPattern(value), 'i').test(value.toUpperCase()), true);
  });
}

function database(rows, options = {}) {
  const calls = [];
  return { calls, from(table) {
    assert.equal(table, 'jobs');
    const ops = [];
    calls.push(ops);
    let head = false;
    const builder = {
      select(columns, config) { ops.push(['select', columns, config]); head = config.head; return this; },
      or(value) { ops.push(['or', value]); return this; },
      filter(...args) { ops.push(['filter', ...args]); return this; },
      in(...args) { ops.push(['in', ...args]); return this; },
      gte(...args) { ops.push(['gte', ...args]); return this; },
      lte(...args) { ops.push(['lte', ...args]); return this; },
      order(...args) { ops.push(['order', ...args]); return this; },
      range(...args) { ops.push(['range', ...args]); return this; },
      then(resolve, reject) {
        if (options.throws) return Promise.reject(new Error('private detail')).then(resolve, reject);
        let selected = rows.filter(row => ops.every(([op, field, value, extra]) => {
          if (op === 'gte') return row[field] != null && row[field] >= value;
          if (op === 'lte') return row[field] != null && row[field] <= value;
          if (op === 'in') return value.includes(row[field]);
          if (op === 'filter') { assert.equal(value, 'imatch'); return new RegExp(extra, 'i').test(row[field]); }
          if (op === 'or') return decodeExpression(field).some(([column, pattern]) => new RegExp(pattern, 'i').test(row[column] ?? ''));
          return true;
        }));
        const count = selected.length;
        const range = ops.find(op => op[0] === 'range');
        if (range) selected = selected.slice(range[1], range[2] + 1);
        return Promise.resolve({ data: head ? null : selected, count,
          error: options.error || (!head && options.rowsError) ? { message: 'private detail' } : null }).then(resolve, reject);
      },
    };
    return builder;
  } };
}
function search(db, claims = { sub: 'me' }) {
  return loadTs('lib/supabase/search.ts', {
    '@/lib/supabase/server': { createClient: async () => db },
    '@/lib/auth/claims': { getClaims: async () => claims },
  }).getSearchJobs;
}
const row = (overrides = {}) => ({ id: '1', title: 'Engineer', company: 'Acme', description: 'Platform',
  location: 'Remote', salary_min: null, salary_max: null, job_type: 'contract', work_mode: 'remote',
  experience_level: 'mid', posted_at: null, created_at: new Date().toISOString(), ...overrides });

test('all server filters are combined before count/range, without owner/source predicates', async () => {
  const db = database([row({ salary_min: 100, salary_max: 200, posted_at: new Date(Date.now() - 1000).toISOString() })]);
  const state = parse({ q: 'Engineer', location: 'remote', company: 'acme', jobType: 'contract',
    workMode: 'remote', experience: 'mid', salaryMin: '100', salaryMax: '200', postedWithin: '7d',
    user_id: 'victim', source: 'curated' });
  const result = await search(db)(state);
  assert.equal(result.count, 1);
  assert.equal(result.jobs.length, 1);
  assert.deepEqual(db.calls[0][0], ['select', '*', { count: 'exact', head: true }]);
  const filters = ops => ops.filter(op => ['or', 'filter', 'in', 'gte', 'lte'].includes(op[0]));
  assert.deepEqual(filters(db.calls[0]), filters(db.calls[1]));
  assert.equal(filters(db.calls[0]).length, 10);
  assert.ok(!db.calls.flat().some(op => ['user_id', 'created_by_user_id', 'source'].includes(op[1])));
  assert.deepEqual(db.calls[1].filter(op => op[0] === 'order'), [
    ['order', 'created_at', { ascending: false }], ['order', 'id', { ascending: false }],
  ]);
});
for (const [postedWithin, days] of [['24h', 1], ['7d', 7], ['30d', 30]]) {
  test('posted_at only, unknown excluded, rolling interval: ' + postedWithin, async () => {
    const now = Date.now();
    const db = database([row(), row({ id: 'recent', posted_at: new Date(now - 1000).toISOString() }),
      row({ id: 'old', posted_at: new Date(now - (days + 1) * 86400000).toISOString() }),
      row({ id: 'future', posted_at: new Date(now + 86400000).toISOString() })]);
    const result = await search(db)(parse({ postedWithin }));
    assert.deepEqual(result.jobs.map(job => job.id), ['recent']);
    const lower = db.calls[0].find(op => op[0] === 'gte');
    assert.equal(lower[1], 'posted_at');
    assert.ok(Math.abs(Date.parse(lower[2]) - (now - days * 86400000)) < 2000);
    assert.ok(!db.calls.flat().some(op => ['gte', 'lte'].includes(op[0]) && op[1] === 'created_at'));
  });
}
test('no posted filter retains unknown posting dates and mapper never substitutes created_at', async () => {
  const db = database([row()]);
  const result = await search(db)(parse({}));
  assert.equal(result.jobs[0].postedAt, null);
  assert.ok(!db.calls.flat().some(op => op[1] === 'posted_at'));
});
test('salary requires only the selected known bound, and zero is active', async () => {
  const rows = [row(), row({ id: 'min', salary_min: 100 }), row({ id: 'max', salary_max: 200 }),
    row({ id: 'both', salary_min: 100, salary_max: 200 })];
  for (const [params, ids] of [[{}, ['1', 'min', 'max', 'both']],
    [{ salaryMin: '0' }, ['min', 'both']], [{ salaryMax: '200' }, ['max', 'both']],
    [{ salaryMin: '100', salaryMax: '200' }, ['both']], [{ salaryMin: '300', salaryMax: '100' }, []]]) {
    assert.deepEqual((await search(database(rows))(parse(params))).jobs.map(job => job.id), ids);
  }
});
for (const [page, from, to, length, effective] of [[1, 0, 19, 20, 1], [2, 20, 39, 20, 2],
  [3, 40, 59, 5, 3], [999, 40, 59, 5, 3]]) {
  test('database pagination page ' + page, async () => {
    const db = database(Array.from({ length: 45 }, (_, i) => row({ id: String(i) })));
    const result = await search(db)(parse({ page: String(page) }));
    assert.deepEqual(pagination(page, 45), { page: effective, totalPages: 3, from, to });
    assert.equal(result.jobs.length, length);
    assert.equal(result.count, 45);
    assert.equal(result.page, effective);
    assert.deepEqual(db.calls[1].find(op => op[0] === 'range'), ['range', from, to]);
  });
}
test('empty count resets page without requesting rows', async () => {
  const db = database([]);
  const result = await search(db)(parse({ page: '99' }));
  assert.equal(result.page, 1);
  assert.equal(result.totalPages, 1);
  assert.equal(db.calls.length, 1);
});
test('auth and database failures do not expose rows or private errors', async () => {
  const unauth = database([row()]);
  assert.match((await search(unauth, null)(parse({}))).error, /signed in/);
  assert.equal(unauth.calls.length, 0);
  for (const options of [{ error: true }, { rowsError: true }, { throws: true }]) {
    const result = await search(database([row()], options))(parse({}));
    assert.deepEqual(result.jobs, []);
    assert.ok(result.error);
    assert.ok(!result.error.includes('private detail'));
  }
});
test('actual Supabase transport preserves quoted expression and exact count/range', async () => {
  const { createClient } = await import('@supabase/supabase-js');
  const requests = [];
  const client = createClient('https://example.supabase.co', 'test-key', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (input, init) => {
      requests.push({ url: new URL(String(input)), init });
      return new Response(JSON.stringify([row()]), { status: 200, headers: { 'Content-Type': 'application/json', 'Content-Range': '0-0/1' } });
    } },
  });
  const text = 'x"),or(source.eq.curated),100%_*\\\\';
  await client.from('jobs').select('*', { count: 'exact' }).or(textSearchExpression(text)).range(20, 39);
  assert.equal(requests[0].url.searchParams.get('or'), '(' + textSearchExpression(text) + ')');
  decodeExpression(requests[0].url.searchParams.get('or').slice(1, -1));
  assert.equal(requests[0].url.searchParams.get('offset'), '20');
  assert.equal(requests[0].url.searchParams.get('limit'), '20');
  assert.match(new Headers(requests[0].init.headers).get('prefer'), /count=exact/);
});

 // Render the real component with lightweight hook/navigation adapters.
 // Inspect React element keys and invoke handlers without adding a DOM dependency.
function searchClientHarness() {
  const navigations = [];
  const form = {};
  const Client = loadTs('app/(app)/search/search-client.tsx', {
    react: {
      useRef: () => ({ current: form }),
      useState: () => [true, () => {}],
      useTransition: () => [false, callback => callback()],
    },
    'next/navigation': { useRouter: () => ({ push: href => navigations.push(href) }) },
    'lucide-react': { Search: 'icon', X: 'icon', SlidersHorizontal: 'icon' },
    '@/components/ui/job-card': { JobCard: 'job-card' },
    '@/components/ui/button': { Button: 'button' },
    '@/components/ui/input': { Input: 'input' },
  }).default;
  function render(filters) {
    const tree = Client({ filters, jobs: [], error: null, count: 0, totalPages: 1 });
    const nodes = [];
    function visit(node) {
      if (Array.isArray(node)) return node.forEach(visit);
      if (!node || typeof node !== 'object' || !node.props) return;
      nodes.push(node);
      visit(node.props.children);
    }
    visit(tree);
    return { tree, nodes, inputs: Object.fromEntries(nodes.filter(node => node.type === 'input')
      .map(node => [node.props.name, node])) };
  }
  return { render, navigations, form };
}
const appliedDraftFields = { q: 'Engineer', location: 'London', company: 'Acme',
  salaryMin: '100', salaryMax: '200' };

test('immediate selection handlers use applied URL filters without reading form drafts', t => {
  t.mock.method(globalThis, 'FormData', function () { throw new Error('Must not read unsubmitted drafts'); });
  const harness = searchClientHarness();
  const applied = parse({ ...appliedDraftFields, page: '3' });
  const { nodes } = harness.render(applied);
  for (const [label, key, value] of [['Contract', 'jobType', ['contract']],
    ['Remote', 'workMode', ['remote']], ['Senior', 'experience', ['senior']]]) {
    nodes.find(node => node.type === 'button' && node.props.children === label).props.onClick();
    const next = parse(Object.fromEntries(new URL(harness.navigations.at(-1), 'https://example.com').searchParams));
    assert.deepEqual(next, { ...applied, [key]: value, page: 1 });
  }
  nodes.find(node => node.type === 'select').props.onChange({ target: { value: '7d' } });
  assert.equal(harness.navigations.at(-1), searchHref({ ...applied, postedWithin: '7d', page: 1 }));
});

test('unrelated selection changes preserve every uncontrolled draft input identity', () => {
  const { render } = searchClientHarness();
  const applied = parse(appliedDraftFields);
  const before = render(applied).inputs;
  for (const changes of [{ jobType: ['contract'] }, { workMode: ['remote'] },
    { experience: ['senior'] }, { postedWithin: '7d' }, { page: 2 }]) {
    const after = render({ ...applied, ...changes }).inputs;
    for (const name of Object.keys(appliedDraftFields)) {
      assert.equal(after[name].key, before[name].key, name + ' must not remount');
      assert.equal(after[name].props.defaultValue, before[name].props.defaultValue);
      assert.equal(after[name].props.value, undefined, 'draft stays uncontrolled');
    }
  }
});

test('each applied field change and history restoration synchronizes only its own input', () => {
  const { render } = searchClientHarness();
  const applied = parse(appliedDraftFields);
  for (const name of Object.keys(appliedDraftFields)) {
    const changed = { ...applied, [name]: name.startsWith('salary') ? 150 : 'Changed' };
    const original = render(applied).inputs;
    for (const state of [changed, applied, changed]) {
      const inputs = render(state).inputs;
      assert.equal(inputs[name].props.defaultValue, state[name]);
      assert.equal(inputs[name].key === original[name].key, state === applied);
      for (const other of Object.keys(appliedDraftFields).filter(key => key !== name)) {
        assert.equal(inputs[other].key, original[other].key);
      }
    }
  }
  assert.notEqual(render(parse({})).inputs.salaryMin.key, render(parse({ salaryMin: '0' })).inputs.salaryMin.key);
});

test('Submit reads and applies all five drafts while preserving applied selections', t => {
  const harness = searchClientHarness();
  const drafts = { q: 'Designer', location: 'Paris', company: 'Studio', salaryMin: '300', salaryMax: '400' };
  t.mock.method(globalThis, 'FormData', function (form) {
    assert.equal(form, harness.form);
    return new Map(Object.entries(drafts));
  });
  const applied = parse({ ...appliedDraftFields, workMode: 'remote', jobType: 'contract',
    experience: 'senior', postedWithin: '30d', page: '4' });
  let prevented = false;
  harness.render(applied).tree.props.onSubmit({ preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.equal(harness.navigations.at(-1), searchHref({ ...applied, ...drafts,
    salaryMin: 300, salaryMax: 400, page: 1 }));
});
