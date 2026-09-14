import { getDiscoverJobs } from '@/lib/supabase/discover';
import { getUserStats } from '@/lib/supabase/user-stats';
import DiscoverClient from './discover-client';

export default async function DiscoverPage() {
  const [{ jobs, actionedIds, error }, stats] = await Promise.all([
    getDiscoverJobs(),
    getUserStats(),
  ]);
  return <DiscoverClient initialSavedCount={stats.savedCount} initialJobs={jobs} initialError={error} initialActionedIds={Array.from(actionedIds)} />;
}
