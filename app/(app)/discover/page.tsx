import Link from 'next/link';
import { getDiscoverJobs } from '@/lib/supabase/discover';
import { getUserStats } from '@/lib/supabase/user-stats';
import DiscoverFeed from './discover-feed';
import { parseDiscoverParams } from '@/lib/jobs/discover-params';
import type { SearchParams } from '@/lib/jobs/search-params';

export default async function DiscoverPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const filters = parseDiscoverParams(params);
  const [{ jobs, actionedIds, error }, stats] = await Promise.all([
    getDiscoverJobs(params),
    getUserStats(),
  ]);
  return (
    <>
      <div className="mb-4 flex justify-end">
        <Link href="/jobs/import" className="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-900 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100">
          Import Jobs
        </Link>
      </div>
      <DiscoverFeed filters={filters} initialSavedCount={stats.savedCount} initialJobs={jobs} initialError={error} initialActionedIds={Array.from(actionedIds)} />
    </>
  );
}
