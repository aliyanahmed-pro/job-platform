import { getDiscoverJobs } from '@/lib/supabase/discover';
import DiscoverClient from './discover-client';

export default async function DiscoverPage() {
  const { jobs, error } = await getDiscoverJobs();
  return <DiscoverClient initialJobs={jobs} initialError={error} />;
}
