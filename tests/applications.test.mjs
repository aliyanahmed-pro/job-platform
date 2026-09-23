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
    // Importing the shared mapper must not score application-detail jobs.
    if (name === '@/lib/jobs/with-personalized-match') return { withPersonalizedMatch: () => { throw Error('Unexpected application scoring'); } };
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


const { APPLICATION_STATUSES } = loadTs('lib/types/index.ts');
const { validateNotes, validateCommunication, safeExternalUrl } = loadTs('lib/applications/validation.ts');
const OWNER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const APP = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const FOREIGN = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const SECOND = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const COMM = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const JOB = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const application = (overrides = {}) => ({
  id: APP, user_id: OWNER, job_id: null, job: null, applied_at: null, status: 'wishlist',
  notes: null, external_apply_url: null, created_at: '2026-09-01T10:00:00Z',
  updated_at: '2026-09-01T10:00:00Z', ...overrides,
});
const communication = (overrides = {}) => ({
  id: COMM, user_id: OWNER, application_id: APP, direction: 'inbound', subject: null,
  content_snippet: null, communication_date: null, created_at: '2026-09-01T10:00:00Z',
  updated_at: '2026-09-01T10:00:00Z', ...overrides,
});
const form = (values = {}) => {
  const data = new FormData();
  for (const [key, value] of Object.entries({ direction: 'inbound', ...values })) data.set(key, value);
  return data;
};

// Simulate RLS on every read/write, then assert the real query/action behavior.
// Live database policy verification remains a separate integration check.
function database({ applications = [application()], communications = [], ...options } = {}) {
  const tables = { applications: structuredClone(applications), application_communications: structuredClone(communications) };
  const calls = [];
  const accessible = app => app.user_id === OWNER && (!app.job_id || !app.job?.created_by_user_id || app.job.created_by_user_id === OWNER);
  const visible = (table, row) => table === 'applications' ? accessible(row) :
    row.user_id === OWNER && tables.applications.some(app => app.id === row.application_id && accessible(app));
  return { tables, calls, from(table) {
    assert.ok(Object.hasOwn(tables, table));
    const call = { table, operation: 'select', filters: [], orders: [], columns: null };
    calls.push(call);
    let payload;
    const query = {
      select(columns) { call.columns = columns; return this; },
      eq(column, value) { call.filters.push([column, value]); return this; },
      order(column, config) { call.orders.push([column, config]); return this; },
      update(value) { call.operation = 'update'; payload = value; call.payload = value; return this; },
      insert(value) { call.operation = 'insert'; payload = value; call.payload = value; return this; },
      delete() { call.operation = 'delete'; return this; },
      maybeSingle() { return execute(true); },
      then(resolve, reject) { return execute(false).then(resolve, reject); },
    };
    async function execute(single) {
      if (options.throws) throw new Error('secret database detail');
      if (options.errorTable === table || options.errorOperation === call.operation) return { data: null, error: { message: 'secret database detail' } };
      let rows = tables[table].filter(row => visible(table, row) && call.filters.every(([column, value]) => row[column] === value));
      if (call.operation === 'insert') {
        assert.equal(table, 'application_communications');
        if (!visible(table, payload)) return { data: null, error: { message: 'private RLS detail' } };
        const added = communication({ ...payload });
        tables[table].push(added);
        rows = [added];
      }
      if (options.zeroRows && ['update', 'delete'].includes(call.operation)) rows = [];
      if (call.operation === 'update') rows.forEach(row => Object.assign(row, payload));
      if (call.operation === 'delete') tables[table] = tables[table].filter(row => !rows.includes(row));
      for (const [column, config] of [...call.orders].reverse()) {
        rows.sort((a, b) => {
          if (a[column] == null && b[column] == null) return 0;
          if (a[column] == null) return config.nullsFirst === false ? 1 : -1;
          if (b[column] == null) return config.nullsFirst === false ? -1 : 1;
          const order = String(a[column]).localeCompare(String(b[column]));
          return config.ascending ? order : -order;
        });
      }
      return { data: single ? rows[0] ?? null : rows, error: null };
    }
    return query;
  } };
}
function modules(db, claims = { sub: OWNER }) {
  const invalidated = [];
  const mocks = {
    '@/lib/supabase/server': { createClient: async () => db },
    '@/lib/auth/claims': { getClaims: async () => claims },
    'next/cache': { revalidatePath: path => invalidated.push(path) },
  };
  return { ...loadTs('lib/supabase/applications.ts', mocks),
    ...loadTs('lib/actions/applications.ts', mocks), invalidated };
}

test('owned detail loads one application and its visible job using authenticated scope', async () => {
  const db = database({ applications: [application({ job_id: JOB, job: {
    id: JOB, title: 'Engineer', company: 'Acme', location: 'Remote', posted_at: null,
  } }), application({ id: SECOND })] });
  const result = await modules(db).getApplicationDetail(APP);
  assert.equal(result.application.id, APP);
  assert.equal(result.application.job.title, 'Engineer');
  assert.equal(result.application.job.postedAt, null);
  assert.equal(db.calls[0].columns, '*, job:jobs(*)');
  assert.deepEqual(db.calls[0].filters, [['id', APP], ['user_id', OWNER]]);
});
test('standalone detail retains null job/applied date/notes and supports empty history', async () => {
  const result = await modules(database()).getApplicationDetail(APP);
  assert.equal(result.application.jobId, null);
  assert.equal(result.application.job, undefined);
  assert.equal(result.application.appliedAt, null);
  assert.equal(result.application.notes, null);
  assert.deepEqual(result.communications, []);
  assert.equal(result.communicationsError, null);
});
test('nonexistent, malformed and other-user applications return the same safe missing result', async () => {
  const db = database({ applications: [application({ id: FOREIGN, user_id: OTHER })] });
  const api = modules(db);
  const missing = await api.getApplicationDetail(APP);
  assert.deepEqual(await api.getApplicationDetail(FOREIGN), missing);
  assert.deepEqual(await api.getApplicationDetail('invalid'), missing);
  assert.equal(missing.application, null);
  assert.equal(missing.error, null);
  assert.ok(db.calls.every(call => call.table === 'applications'));
});
test('application linked to another user private job is not exposed', async () => {
  const db = database({ applications: [application({ job_id: JOB, job: { created_by_user_id: OTHER } })] });
  assert.equal((await modules(db).getApplicationDetail(APP)).application, null);
});
test('unauthenticated detail requests require login without querying data', async () => {
  const db = database();
  assert.equal((await modules(db, null).getApplicationDetail(APP)).unauthenticated, true);
  assert.equal(db.calls.length, 0);
});
test('communications newest first, unknown dates last, stable ties and nullable fields', async () => {
  const db = database({ communications: [
    communication({ id: 'unknown', created_at: '2026-10-01T00:00:00Z' }),
    communication({ id: 'old', communication_date: '2026-08-01' }),
    communication({ id: 'recent-a', communication_date: '2026-09-01' }),
    communication({ id: 'recent-b', communication_date: '2026-09-01' }),
    communication({ id: 'newest', communication_date: '2026-09-01', created_at: '2026-09-02T00:00:00Z' }),
    communication({ id: 'private', user_id: OTHER }),
    communication({ id: 'different-app', application_id: SECOND }),
  ] });
  const result = await modules(db).getApplicationDetail(APP);
  assert.deepEqual(result.communications.map(row => row.id), ['newest', 'recent-b', 'recent-a', 'old', 'unknown']);
  assert.equal(result.communications.at(-1).communicationDate, null);
  assert.equal(result.communications[0].subject, null);
  assert.equal(result.communications[0].contentSnippet, null);
  assert.deepEqual(db.calls[1].orders, [
    ['communication_date', { ascending: false, nullsFirst: false }],
    ['created_at', { ascending: false }], ['id', { ascending: false }],
  ]);
});
test('detail and communications database errors are sanitized and distinct from empty history', async () => {
  for (const options of [{ errorTable: 'applications' }, { throws: true }]) {
    const result = await modules(database(options)).getApplicationDetail(APP);
    assert.equal(result.application, null);
    assert.ok(result.error);
    assert.ok(!result.error.includes('secret'));
  }
  const result = await modules(database({ errorTable: 'application_communications' })).getApplicationDetail(APP);
  assert.equal(result.application.id, APP);
  assert.ok(result.communicationsError);
  assert.ok(!result.communicationsError.includes('secret'));
});

for (const status of APPLICATION_STATUSES) {
  test('shared status action accepts ' + status + ' and revalidates both routes', async () => {
    const db = database();
    const api = modules(db);
    assert.equal((await api.updateApplicationStatus(APP, status)).success, true);
    assert.equal(db.tables.applications[0].status, status);
    assert.equal(db.tables.applications[0].applied_at, null);
    assert.deepEqual(api.invalidated, ['/applications', '/applications/' + APP]);
    assert.deepEqual(db.calls[0].filters, [['id', APP], ['user_id', OWNER]]);
    assert.deepEqual(db.calls[0].payload, { status });
  });
}
test('invalid statuses never reach the database', async () => {
  const db = database();
  for (const status of ['admin', 'APPLIED', '', null, {}]) assert.ok((await modules(db).updateApplicationStatus(APP, status)).error);
  assert.equal(db.calls.length, 0);
});
test('notes trimmed, blank becomes null, and other fields remain unchanged', async () => {
  const db = database();
  const api = modules(db);
  assert.equal((await api.updateApplicationNotes(APP, '  Follow up\nsoon  ')).success, true);
  assert.equal(db.tables.applications[0].notes, 'Follow up\nsoon');
  assert.equal(db.tables.applications[0].status, 'wishlist');
  assert.equal((await api.updateApplicationNotes(APP, ' \n\t ')).success, true);
  assert.equal(db.tables.applications[0].notes, null);
  assert.deepEqual(api.invalidated, ['/applications', '/applications/' + APP, '/applications', '/applications/' + APP]);
});
test('notes reject nontext and excessive length, allow exact limit', async () => {
  assert.equal(validateNotes('x'.repeat(10000)).notes.length, 10000);
  const db = database();
  for (const notes of [null, {}, 1, 'x'.repeat(10001)]) assert.ok((await modules(db).updateApplicationNotes(APP, notes)).error);
  assert.equal(db.calls.length, 0);
});
for (const action of ['updateApplicationNotes', 'updateApplicationStatus']) {
  test(action + ' rejects unauthenticated, missing, foreign and zero-row updates', async () => {
    const value = action === 'updateApplicationNotes' ? 'note' : 'applied';
    const db = database({ applications: [application({ id: FOREIGN, user_id: OTHER })] });
    const unauth = modules(db, null);
    assert.ok((await unauth[action](APP, value)).error);
    assert.equal(db.calls.length, 0);
    const api = modules(db);
    for (const id of [APP, FOREIGN, 'bad-id']) assert.ok((await api[action](id, value)).error);
    assert.deepEqual(api.invalidated, []);
    assert.equal(db.tables.applications[0].notes, null);
    assert.ok((await modules(database({ zeroRows: true }))[action](APP, value)).error);
  });
}
for (const direction of ['inbound', 'outbound']) {
  test('logs valid ' + direction + ', trims fields and ignores forged ownership/parent values', async () => {
    const db = database();
    const api = modules(db);
    const result = await api.addApplicationCommunication(APP, form({
      direction, subject: ' Subject ', contentSnippet: ' Summary ', communicationDate: ' 2024-02-29 ',
      user_id: OTHER, userId: OTHER, application_id: FOREIGN, source: 'curated',
    }));
    assert.equal(result.success, true);
    assert.deepEqual(db.calls[1].payload, {
      direction, subject: 'Subject', content_snippet: 'Summary', communication_date: '2024-02-29',
      application_id: APP, user_id: OWNER,
    });
    assert.deepEqual(api.invalidated, ['/applications', '/applications/' + APP]);
  });
}
test('optional communication fields may be null without fabricated dates', async () => {
  const db = database();
  assert.equal((await modules(db).addApplicationCommunication(APP, form({
    subject: '  ', contentSnippet: '\n', communicationDate: '',
  }))).success, true);
  assert.equal(db.tables.application_communications[0].subject, null);
  assert.equal(db.tables.application_communications[0].content_snippet, null);
  assert.equal(db.tables.application_communications[0].communication_date, null);
});
test('invalid communication directions are rejected', async () => {
  const db = database();
  for (const direction of ['incoming', 'outgoing', 'INBOUND', '', 'admin']) {
    assert.ok((await modules(db).addApplicationCommunication(APP, form({ direction }))).error);
  }
  assert.equal(db.calls.length, 0);
});
for (const date of ['2023-02-29', '2026-02-30', '2026-13-01', '2026-00-01', '2026-1-1',
  '2026-09-01T10:00:00Z', '1899-12-31', '2101-01-01', 'not-a-date']) {
  test('reject malformed/out-of-range communication date: ' + date, () => {
    assert.ok(validateCommunication(form({ communicationDate: date })).error);
  });
}
test('communication text limits and nontext fields are validated', () => {
  assert.ok(validateCommunication(form({ subject: 'x'.repeat(200), contentSnippet: 'x'.repeat(500) })).entry);
  for (const values of [{ subject: 'x'.repeat(201) }, { contentSnippet: 'x'.repeat(501) },
    { subject: new Blob(['file']) }, { contentSnippet: new Blob(['file']) }, { communicationDate: new Blob(['file']) }]) {
    assert.ok(validateCommunication(form(values)).error);
  }
});
test('communication insert requires accessible parent and authentication', async () => {
  const db = database({ applications: [application({ id: FOREIGN, user_id: OTHER })] });
  assert.ok((await modules(db, null).addApplicationCommunication(APP, form())).error);
  assert.equal(db.calls.length, 0);
  const api = modules(db);
  for (const id of [APP, FOREIGN, 'invalid']) assert.ok((await api.addApplicationCommunication(id, form())).error);
  assert.ok(db.calls.every(call => call.table === 'applications'));
  assert.equal(db.tables.application_communications.length, 0);
});
test('deletion requires auth, accessible parent, matching application and owned communication', async () => {
  const db = database({ applications: [application(), application({ id: SECOND }), application({ id: FOREIGN, user_id: OTHER })],
    communications: [communication(), communication({ id: SECOND, application_id: SECOND }),
      communication({ id: FOREIGN, application_id: FOREIGN, user_id: OTHER })] });
  assert.ok((await modules(db, null).deleteApplicationCommunication(APP, COMM)).error);
  assert.equal(db.calls.length, 0);
  const api = modules(db);
  for (const [app, id] of [[FOREIGN, FOREIGN], [APP, SECOND], [APP, FOREIGN], [APP, APP], [APP, 'invalid']]) {
    assert.ok((await api.deleteApplicationCommunication(app, id)).error);
  }
  assert.equal(db.tables.application_communications.length, 3);
  assert.equal((await api.deleteApplicationCommunication(APP, COMM)).success, true);
  assert.equal(db.tables.application_communications.length, 2);
  assert.deepEqual(db.calls.at(-1).filters, [['id', COMM], ['application_id', APP], ['user_id', OWNER]]);
  assert.deepEqual(api.invalidated, ['/applications', '/applications/' + APP]);
});
test('mutation database errors/throws are sanitized and do not revalidate', async () => {
  for (const options of [{ throws: true }, { errorOperation: 'update' }, { errorOperation: 'insert' }, { errorOperation: 'delete' }]) {
    const api = modules(database({ communications: [communication()], ...options }));
    const action = options.errorOperation === 'insert' ? () => api.addApplicationCommunication(APP, form())
      : options.errorOperation === 'delete' ? () => api.deleteApplicationCommunication(APP, COMM)
      : () => api.updateApplicationNotes(APP, 'note');
    const result = await action();
    assert.ok(result.error);
    assert.ok(!/secret|private/.test(result.error));
    assert.deepEqual(api.invalidated, []);
  }
});
test('external URLs allow only http/https, preventing executable stored links', () => {
  assert.equal(safeExternalUrl('https://example.com/apply'), 'https://example.com/apply');
  for (const value of [null, '', 'javascript:alert(1)', 'data:text/html,x', '/relative', 'invalid']) assert.equal(safeExternalUrl(value), null);
});
test('detail route maps missing/not-visible to notFound and unauthenticated to login', async () => {
  for (const [result, expected] of [
    [{ application: null, error: null }, 'not-found'],
    [{ unauthenticated: true }, 'redirect:/login'],
  ]) {
    const Page = loadTs('app/(app)/applications/[id]/page.tsx', {
      'next/link': 'link',
      'next/navigation': { notFound() { throw new Error('not-found'); }, redirect(path) { throw new Error('redirect:' + path); } },
      '@/lib/supabase/applications': { getApplicationDetail: async id => { assert.equal(id, APP); return result; } },
      './application-detail-client': 'detail',
    }).default;
    await assert.rejects(() => Page({ params: Promise.resolve({ id: APP }) }), { message: expected });
  }
});
