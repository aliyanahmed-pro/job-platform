import { redirect } from 'next/navigation';
import { getSearchJobs } from '@/lib/supabase/search';
import { parseSearchParams, searchHref, type SearchParams } from '@/lib/jobs/search-params';
import SearchClient from './search-client';

export default async function SearchPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const filters = parseSearchParams(await searchParams);
  const result = await getSearchJobs(filters);
  if (!result.error && result.page !== filters.page) {
    redirect(searchHref({ ...filters, page: result.page }));
  }
  return <SearchClient filters={filters} jobs={result.jobs} error={result.error}
    count={result.count} totalPages={result.totalPages} />;
}
