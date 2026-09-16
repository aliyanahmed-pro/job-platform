'use client';

import { useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { importCsvJobsAction } from '@/lib/actions/import-csv-jobs';
import type { CsvImportResult } from '@/lib/jobs/csv-import';

export function CsvImportForm() {
  const inFlight = useRef(false);
  const [pending, startTransition] = useTransition();
  const [filename, setFilename] = useState('');
  const [result, setResult] = useState<CsvImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    const form = new FormData(event.currentTarget);
    const file = form.get('file');
    setResult(null);
    setError(null);
    if (!(file instanceof File) || !file.name.toLowerCase().endsWith('.csv')) {
      setError('Select a .csv file.');
      return;
    }
    if (!file.size || file.size > 2 * 1024 * 1024) {
      setError('Choose a nonempty CSV file no larger than 2 MiB.');
      return;
    }
    inFlight.current = true;
    startTransition(async () => {
      try { setResult(await importCsvJobsAction(form)); }
      catch { setError('Import response unavailable. Check Search before retrying; some jobs may have been saved.'); }
      finally { inFlight.current = false; }
    });
  }

  return (
    <section aria-labelledby="csv-heading" className="max-w-2xl rounded-2xl border border-zinc-100 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
      <h2 id="csv-heading" className="text-lg font-bold">Import a CSV</h2>
      <p className="mt-2 text-sm text-zinc-500">Import up to 500 jobs, private to you. CSV files only, up to 2 MiB. Invalid rows and duplicates are skipped.</p>
      <div className="my-4 space-y-2 text-sm">
        <p>Required headers: <code>title, company</code></p>
        <p>Optional headers: <code className="break-words">description, location, source_url, job_type, work_mode, experience_level, salary_min, salary_max</code></p>
        <p className="text-zinc-500">Headers ignore case and surrounding spaces. Other columns are ignored. Location and description may be blank.</p>
        <details className="text-zinc-500">
          <summary className="cursor-pointer">Allowed values and duplicate matching</summary>
          <p className="mt-2">job_type: full_time, part_time, contract, internship. work_mode: remote, hybrid, onsite. experience_level: entry, mid, senior, lead. Blank values default to full_time, remote, and mid.</p>
          <p className="mt-2">Salaries must be non-negative whole numbers; source_url must use http or https. Jobs match duplicates by URL when supplied, otherwise by title, company, and location, ignoring case and repeated whitespace. Only your private jobs and this CSV are compared.</p>
        </details>
      </div>
      <form onSubmit={submit} className="space-y-3" aria-busy={pending}>
        <label htmlFor="csv-file" className="block text-sm font-semibold">CSV file</label>
        <input id="csv-file" name="file" type="file" accept=".csv" required disabled={pending}
          className="block w-full text-sm file:mr-3 file:rounded-md file:border file:border-zinc-200 file:px-3 file:py-2"
          onChange={(event) => { setFilename(event.target.files?.[0]?.name ?? ''); setResult(null); setError(null); }} />
        {filename && <p className="break-all text-sm text-zinc-500">Selected: {filename}</p>}
        <Button type="submit" disabled={pending || !filename}>{pending ? 'Importing...' : 'Import CSV'}</Button>
      </form>
      <div aria-live="polite" className="mt-4 text-sm">
        {pending && <p>Checking rows and importing jobs...</p>}
        {error && <p role="alert" className="text-rose-600">{error}</p>}
        {result && <div className="space-y-3">
          {result.error && <p role="alert" className="text-rose-600">{result.error}</p>}
          <p>Total: {result.totalRows} | Imported: {result.importedRows} | Duplicates skipped: {result.duplicateRows} | Invalid skipped: {result.invalidRows} | Failed/unconfirmed: {result.failedRows}</p>
          {result.importedRows > 0 && <Link href="/search" className="font-semibold text-indigo-600 underline">View imported jobs in Search</Link>}
          {result.rowErrors.length > 0 && <details open>
            <summary className="cursor-pointer font-semibold">Row errors ({result.rowErrors.length})</summary>
            <p className="my-2 text-xs text-zinc-500">Row numbers are CSV line numbers; multiline cells use their ending line.</p>
            <ul className="max-h-60 space-y-1 overflow-y-auto rounded-lg bg-zinc-50 p-3 dark:bg-zinc-900">
              {result.rowErrors.map(({ row, message }) => <li key={row}>Row {row}: {message}</li>)}
            </ul>
          </details>}
        </div>}
      </div>
    </section>
  );
}
