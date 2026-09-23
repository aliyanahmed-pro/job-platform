import { redirect } from 'next/navigation';
import { getSavedJobs } from '@/lib/supabase/saved';
import { parseSavedParams, savedHref } from '@/lib/jobs/saved-params';
import type { SearchParams } from '@/lib/jobs/search-params';
import SavedClient from './saved-client';

export default async function SavedPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const state = parseSavedParams(await searchParams);
  const result = await getSavedJobs(state);
  if (!result.error && result.page !== state.page) {
    redirect(savedHref({ ...state, page: result.page }));
  }
  // Reset optimistic removals after navigation or a refreshed page membership/count.
  const key = savedHref(state) + ':' + result.count + ':' + result.jobs.map(job => job.id).join(',');
  return <SavedClient key={key} initialJobs={result.jobs} initialError={result.error}
    state={state} count={result.count} totalPages={result.totalPages} />;
}
