'use server';

import { getClaims } from '@/lib/auth/claims';
import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { emptyCsvResult, importCsvJobs, MAX_CSV_BYTES, type CsvImportResult } from '@/lib/jobs/csv-import';

export async function importCsvJobsAction(form: FormData): Promise<CsvImportResult> {
  let result: CsvImportResult;
  try {
    const claims = await getClaims();
    if (!claims?.sub) return emptyCsvResult('You must be signed in to import jobs.');
    const file = form instanceof FormData ? form.get('file') : null;
    if (!(file instanceof File) || !file.name.toLowerCase().endsWith('.csv')) {
      return emptyCsvResult('Select a .csv file.');
    }
    if (!file.size || file.size > MAX_CSV_BYTES) {
      return emptyCsvResult('Choose a nonempty CSV file no larger than 2 MiB.');
    }
    const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
    const supabase = await createClient();
    result = await importCsvJobs(text, claims.sub, supabase);
  } catch {
    return emptyCsvResult('Unable to read the CSV or start the import. Use a UTF-8 CSV and try again.');
  }
  if (result.importedRows > 0) {
    try {
      revalidatePath('/search');
      revalidatePath('/discover');
    } catch {
      result.error = [result.error, 'Jobs were saved, but the job lists could not be refreshed. Reload the page.'].filter(Boolean).join(' ');
    }
  }
  return result;
}
