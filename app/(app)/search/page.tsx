import { getSearchJobs } from '@/lib/supabase/search';
import SearchClient from './search-client';

export default async function SearchPage() {
  const { jobs, error } = await getSearchJobs();
  return <SearchClient initialJobs={jobs} initialError={error ?? null} />;
}
