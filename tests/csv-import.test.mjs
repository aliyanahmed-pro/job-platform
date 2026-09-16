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
    if (name.startsWith('@/')) return loadTs(name.slice(2) + '.ts', mocks);
    if (name.startsWith('.')) return loadTs(path.resolve(path.dirname(filename), name) + '.ts', mocks);
    return nativeRequire(name);
  };
  const { outputText } = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  new Function('require', 'module', 'exports', outputText)(localRequire, loadedModule, loadedModule.exports);
  return loadedModule.exports;
}
const { importCsvJobs, duplicateKey } = loadTs('lib/jobs/csv-import.ts');
const { validateJob } = loadTs('lib/jobs/validation.ts');

function database(existing = [], options = {}) {
  const batches = [];
  const lookups = [];
  return { batches, lookups, from(table) {
    assert.equal(table, 'jobs');
    return {
      select(columns) {
        assert.equal(columns, 'title, company, location, source_url');
        return { eq(column, owner) {
          assert.equal(column, 'created_by_user_id');
          lookups.push(owner);
          return { order(column, order) {
            assert.equal(column, 'id');
            assert.deepEqual(order, { ascending: true });
            return { async range(start, end) {
              if (options.lookupFails) return { data: null, error: { message: 'private DB detail' } };
              const owned = existing.filter(job => job.created_by_user_id === owner);
              return { data: owned.slice(start, Math.min(end + 1, start + (options.pageSize ?? 500))), error: null };
            } };
          } };
        } };
      },
      async insert(rows) {
        assert.ok(rows.length <= 50);
        batches.push(rows);
        if (options.throwBatch === batches.length) throw new Error('private DB detail');
        return { error: options.failBatch === batches.length ? { message: 'private DB detail' } : null };
      },
    };
  } };
}
const csv = (count) => 'title,company\n' + Array.from({ length: count }, (_, i) => 'Role ' + i + ',Acme').join('\n');
const job = (overrides = {}) => ({ title: 'Engineer', company: 'Acme', location: '', source_url: null, created_by_user_id: 'me', ...overrides });
const upload = (text, name = 'jobs.csv') => {
  const form = new FormData();
  form.set('file', new File([text], name));
  form.set('user_id', 'attacker');
  form.set('source', 'curated');
  return form;
};

for (const newline of ['\n', '\r\n']) {
  test('valid two-row CSV with quoted commas, escaped quotes, blank cells and ' + JSON.stringify(newline), async () => {
    const db = database();
    const text = [' TITLE , Company ,location,description',
      '"Engineer, Platform","Acme, ""Labs""",,', ' Designer , Studio , Remote , Notes '].join(newline);
    const result = await importCsvJobs(text, 'me', db);
    assert.equal(result.importedRows, 2);
    assert.equal(result.totalRows, 2);
    assert.equal(result.invalidRows, 0);
    assert.equal(db.batches[0][0].title, 'Engineer, Platform');
    assert.equal(db.batches[0][0].company, 'Acme, "Labs"');
    assert.equal(db.batches[0][0].description, '');
    assert.equal(db.batches[0][1].description, 'Notes');
  });
}

for (const [header, row, message] of [
  ['title,company', ',Acme', /title is required/],
  ['title,company', 'Engineer,   ', /Company is required/],
  ['title,company,job_type', 'Engineer,Acme,invalid', /job type/],
  ['title,company,work_mode', 'Engineer,Acme,invalid', /work mode/],
  ['title,company,experience_level', 'Engineer,Acme,invalid', /experience level/],
  ['title,company,salary_min', 'Engineer,Acme,-1', /Salary minimum/],
  ['title,company,salary_min', 'Engineer,Acme,1.5', /Salary minimum/],
  ['title,company,salary_min', 'Engineer,Acme,2147483648', /Salary minimum/],
  ['title,company,salary_min,salary_max', 'Engineer,Acme,100,99', /greater than or equal/],
  ['title,company,source_url', 'Engineer,Acme,ftp://example.com', /http or https/],
]) {
  test('server validation: ' + row, async () => {
    const db = database();
    const result = await importCsvJobs(header + '\n' + row, 'me', db);
    assert.equal(result.invalidRows, 1);
    assert.equal(result.rowErrors[0].row, 2);
    assert.match(result.rowErrors[0].message, message);
    assert.equal(db.batches.length, 0);
  });
}

test('invalid rows do not prevent valid rows; line numbers survive multiline cells and blank lines', async () => {
  const db = database();
  const result = await importCsvJobs('title,company,description\n"Engineer\nPlatform",Acme,ok\n\n,Acme,bad\nDesigner,Studio,ok', 'me', db);
  assert.equal(result.importedRows, 2);
  assert.equal(result.invalidRows, 1);
  assert.equal(result.rowErrors[0].row, 5);
});

test('duplicate within CSV uses normalized fallback and URL identities', async () => {
  const db = database();
  const result = await importCsvJobs('title,company,location,source_url\nSenior  Engineer, ACME , New  York ,\n senior engineer ,acme,new york,\nA,B,,HTTPS://EXAMPLE.COM:443/jobs/1\nDifferent,Other,,https://example.com/jobs/1', 'me', db);
  assert.equal(result.importedRows, 2);
  assert.equal(result.duplicateRows, 2);
});

test('existing duplicates are user scoped; curated and other users do not block or leak', async () => {
  const db = database([
    job(), job({ title: 'Other', created_by_user_id: 'someone-else' }),
    job({ title: 'Curated', created_by_user_id: null }),
    job({ title: 'URL job', source_url: 'https://example.com/job' }),
  ], { pageSize: 1 });
  const result = await importCsvJobs('title,company,source_url\nEngineer,ACME,\nOther,Acme,\nCurated,Acme,\nNew title,New company,HTTPS://EXAMPLE.COM/job', 'me', db);
  assert.equal(result.importedRows, 2);
  assert.equal(result.duplicateRows, 2);
  assert.deepEqual(db.lookups, ['me', 'me', 'me']);
  assert.ok(!JSON.stringify(result).includes('someone-else'));
});

test('URL identity is primary; different URLs with the same text remain distinct', () => {
  assert.notEqual(duplicateKey(job({ source_url: 'https://a.test/1' })), duplicateKey(job({ source_url: 'https://a.test/2' })));
  assert.notEqual(duplicateKey(job()), duplicateKey(job({ source_url: 'https://a.test/1' })));
});

test('501 rows are rejected before lookup or insertion', async () => {
  const db = database();
  const result = await importCsvJobs(csv(501), 'me', db);
  assert.match(result.error, /500/);
  assert.equal(result.totalRows, 501);
  assert.equal(db.lookups.length, 0);
  assert.equal(db.batches.length, 0);
});

test('exactly 500 rows are allowed in ten batches of 50', async () => {
  const db = database();
  const result = await importCsvJobs(csv(500), 'me', db);
  assert.equal(result.importedRows, 500);
  assert.deepEqual(db.batches.map(batch => batch.length), Array(10).fill(50));
});

for (const option of ['failBatch', 'throwBatch']) {
  test(option + ': failed batches are not claimed as imported and later batches continue', async () => {
    const db = database([], { [option]: 2 });
    const result = await importCsvJobs(csv(101), 'me', db);
    assert.equal(result.importedRows, 51);
    assert.equal(result.failedRows, 50);
    assert.equal(result.rowErrors.length, 50);
    assert.equal(result.rowErrors[0].row, 52);
    assert.match(result.error, /batches/);
    assert.ok(!JSON.stringify(result).includes('private DB detail'));
  });
}

test('lookup failure prevents inserts', async () => {
  const db = database([], { lookupFails: true });
  const result = await importCsvJobs(csv(2), 'me', db);
  assert.match(result.error, /duplicates/);
  assert.equal(result.importedRows, 0);
  assert.equal(db.batches.length, 0);
});

test('required/duplicate headers and malformed quoting reject file; wrong cell count skips row', async () => {
  for (const text of ['company\nAcme', 'title,title,company\nA,B,C', 'title,company\n"unclosed,Acme']) {
    const db = database();
    assert.ok((await importCsvJobs(text, 'me', db)).error);
    assert.equal(db.batches.length, 0);
  }
  const result = await importCsvJobs('title,company\nA,B,extra\nGood,Acme', 'me', database());
  assert.equal(result.invalidRows, 1);
  assert.equal(result.importedRows, 1);
});

test('BOM, formulas and unknown columns are treated strictly as data', async () => {
  const db = database();
  const result = await importCsvJobs('\uFEFFtitle,company,source,owner,user_id,created_by_user_id\n=1+1,Acme,curated,other,other,other', 'me', db);
  assert.equal(result.importedRows, 1);
  assert.equal(db.batches[0][0].title, '=1+1');
  assert.equal(db.batches[0][0].source, 'csv_imported');
  assert.equal(db.batches[0][0].created_by_user_id, 'me');
  assert.ok(!Object.hasOwn(db.batches[0][0], 'owner'));
  assert.ok(!Object.hasOwn(db.batches[0][0], 'user_id'));
});

function action(db, claims = { sub: 'verified-user' }, paths = []) {
  return loadTs('lib/actions/import-csv-jobs.ts', {
    '@/lib/auth/claims': { getClaims: async () => claims },
    '@/lib/supabase/server': { createClient: async () => db },
    'next/cache': { revalidatePath: (route) => paths.push(route) },
  }).importCsvJobsAction;
}

test('action forces source and authenticated owner, ignores forged input and refreshes feeds', async () => {
  const db = database();
  const paths = [];
  const result = await action(db, { sub: 'verified-user' }, paths)(upload('title,company,source,created_by_user_id\nEngineer,Acme,curated,attacker'));
  assert.equal(result.importedRows, 1);
  assert.equal(db.batches[0][0].source, 'csv_imported');
  assert.equal(db.batches[0][0].created_by_user_id, 'verified-user');
  assert.deepEqual(paths, ['/search', '/discover']);
});

test('action rejects unauthenticated requests, non-csv files, empty and oversized uploads', async () => {
  const db = database();
  assert.match((await action(db, null)(upload(csv(2)))).error, /signed in/);
  assert.match((await action(db)(upload(csv(2), 'jobs.txt'))).error, /csv file/);
  assert.match((await action(db)(upload(''))).error, /nonempty/);
  assert.match((await action(db)(upload('x'.repeat(2 * 1024 * 1024 + 1)))).error, /2 MiB/);
  assert.equal(db.batches.length, 0);
});

test('shared validation preserves manual and paste required-field behavior', () => {
  const form = { title: ' Engineer ', company: ' Acme ', location: '  ', description: '\t' };
  assert.ok(validateJob(form, 'user_manual').job);
  assert.match(validateJob(form, 'user_pasted').error, /Location is required/);
  assert.match(validateJob({ ...form, location: 'Remote' }, 'user_pasted').error, /Description is required/);
  for (const source of ['user_manual', 'user_pasted', 'csv_imported']) {
    assert.match(validateJob({ ...form, title: '  ' }, source).error, /title is required/);
    assert.match(validateJob({ ...form, company: '  ' }, source).error, /Company is required/);
  }
});

test('all optional blank cells use shared defaults', async () => {
  const db = database();
  const result = await importCsvJobs('title,company,description,location,source_url,job_type,work_mode,experience_level,salary_min,salary_max\nEngineer,Acme,,,,,,,,', 'me', db);
  assert.equal(result.importedRows, 1);
  assert.deepEqual(db.batches[0][0], {
    title: 'Engineer', company: 'Acme', description: '', location: '',
    source_url: null, job_type: 'full_time', work_mode: 'remote', experience_level: 'mid',
    salary_min: null, salary_max: null, source: 'csv_imported', created_by_user_id: 'me', match_score: null,
  });
});
for (const [name, first, second, matches] of [
  ['scheme and hostname ignore case', 'HTTPS://Example.com/job', 'https://example.com/job', true],
  ['pathname preserves case', 'https://example.com/Job', 'https://example.com/job', false],
  ['query values preserve case', 'https://example.com/job?id=A', 'https://example.com/job?id=a', false],
]) {
  test('URL duplicate normalization: ' + name, async () => {
    assert.equal(duplicateKey(job({ source_url: first })) === duplicateKey(job({ source_url: second })), matches);
    const db = database();
    const result = await importCsvJobs('title,company,source_url\nEngineer,Acme,' + first + '\nEngineer,Acme,' + second, 'me', db);
    assert.equal(result.importedRows, matches ? 1 : 2);
    assert.equal(result.duplicateRows, matches ? 1 : 0);
  });
}