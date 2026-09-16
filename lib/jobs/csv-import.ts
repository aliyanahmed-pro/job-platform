import { parse } from 'csv-parse/sync';
import type { SupabaseClient } from '@supabase/supabase-js';
import { validateJob, type CreateJobFormData } from './validation';

export const CSV_HEADERS = ['title', 'company', 'description', 'location', 'source_url',
  'job_type', 'work_mode', 'experience_level', 'salary_min', 'salary_max'] as const;
export const MAX_CSV_BYTES = 2 * 1024 * 1024;

export interface CsvImportResult {
  totalRows: number;
  importedRows: number;
  duplicateRows: number;
  invalidRows: number;
  failedRows: number;
  rowErrors: { row: number; message: string }[];
  error?: string;
}

export function emptyCsvResult(error?: string): CsvImportResult {
  return { totalRows: 0, importedRows: 0, duplicateRows: 0, invalidRows: 0,
    failedRows: 0, rowErrors: [], ...(error ? { error } : {}) };
}

type Identity = { title: string; company: string; location: string | null; source_url: string | null };
const normalize = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();

export function duplicateKey(job: Identity): string {
  if (job.source_url?.trim()) {
    let url = job.source_url.trim();
    try { url = new URL(url).toString(); } catch { /* Compare historical invalid URLs as text. */ }
    // URL serialization normalizes scheme/hostname while preserving path/query case.
    return 'url:' + url;
  }
  return 'text:' + JSON.stringify([job.title, job.company, job.location ?? ''].map(normalize));
}

// Internal server workflow. Only the authenticated action supplies userId and the SSR client.
export async function importCsvJobs(text: string, userId: string, supabase: SupabaseClient): Promise<CsvImportResult> {
  const result = emptyCsvResult();
  let records: { record: string[]; info: { lines: number } }[];
  try {
    // csv-parse's declarations omit the record/info wrapper returned by info: true.
    records = parse(text, { bom: true, skip_empty_lines: true, relax_column_count: true, info: true }) as unknown as typeof records;
  } catch {
    return emptyCsvResult('Could not parse CSV. Check quoted cells and use a comma-separated UTF-8 file. No rows were imported.');
  }
  result.totalRows = Math.max(0, records.length - 1);
  if (result.totalRows > 500) {
    return { ...result, error: 'CSV exceeds the maximum of 500 data rows. No rows were imported.' };
  }
  const headers = records[0]?.record.map(header => header.trim().toLowerCase()) ?? [];
  if (!headers.includes('title') || !headers.includes('company')) {
    return { ...result, error: 'CSV must include title and company headers. No rows were imported.' };
  }
  if (new Set(headers).size !== headers.length) {
    return { ...result, error: 'CSV contains duplicate headers. No rows were imported.' };
  }
  if (!result.totalRows) return { ...result, error: 'CSV contains no data rows.' };

  const fields: Record<typeof CSV_HEADERS[number], keyof CreateJobFormData> = {
    title: 'title', company: 'company', description: 'description', location: 'location',
    source_url: 'sourceUrl', job_type: 'jobType', work_mode: 'workMode',
    experience_level: 'experienceLevel', salary_min: 'salaryMin', salary_max: 'salaryMax',
  };
  type Job = NonNullable<ReturnType<typeof validateJob>['job']>;
  const valid: { row: number; job: Job }[] = [];
  for (const { record, info } of records.slice(1)) {
    // Report physical CSV line numbers (the ending line for multiline records).
    if (record.length !== headers.length) {
      result.invalidRows++;
      result.rowErrors.push({ row: info.lines, message: 'Cell count does not match the header count.' });
      continue;
    }
    const form: CreateJobFormData = { title: '', company: '' };
    // Explicit allowlist: extra columns, including source/owner/user_id, are never used.
    for (const header of CSV_HEADERS) {
      const index = headers.indexOf(header);
      if (index !== -1) form[fields[header]] = record[index];
    }
    const validated = validateJob(form, 'csv_imported');
    if (validated.error || !validated.job) {
      result.invalidRows++;
      result.rowErrors.push({ row: info.lines, message: validated.error ?? 'Invalid job.' });
    } else {
      valid.push({ row: info.lines, job: validated.job });
    }
  }
  if (!valid.length) return result;

  const seen = new Set<string>();
  try {
    // Page through only this user's private jobs; curated and other owners never participate.
    let offset = 0;
    while (true) {
      const { data, error } = await supabase.from('jobs')
        .select('title, company, location, source_url')
        .eq('created_by_user_id', userId).order('id', { ascending: true }).range(offset, offset + 499);
      if (error || !data) throw new Error('Duplicate lookup failed');
      if (!data.length) break;
      for (const job of data as Identity[]) seen.add(duplicateKey(job));
      offset += data.length;
    }
  } catch {
    return { ...result, error: 'Could not check existing jobs for duplicates. No rows were imported.' };
  }

  const pending = valid.filter(({ job }) => {
    const key = duplicateKey(job);
    if (seen.has(key)) { result.duplicateRows++; return false; }
    seen.add(key);
    return true;
  });
  for (let offset = 0; offset < pending.length; offset += 50) {
    const batch = pending.slice(offset, offset + 50);
    try {
      const { error } = await supabase.from('jobs').insert(batch.map(({ job }) => ({
        ...job, source: 'csv_imported', created_by_user_id: userId, match_score: null,
      })));
      if (error) throw new Error('Batch insert failed');
      result.importedRows += batch.length;
    } catch {
      result.failedRows += batch.length;
      result.error = 'One or more batches could not be confirmed as imported. Review failed rows before retrying.';
      for (const { row } of batch) result.rowErrors.push({ row, message: 'Database batch failed; import not confirmed.' });
    }
  }
  result.rowErrors.sort((a, b) => a.row - b.row);
  return result;
}
