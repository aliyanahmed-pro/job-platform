import { createClient } from '@/lib/supabase/server';
import { getClaims } from '@/lib/auth/claims';
import { mapDbToJob } from './discover';
import { withPersonalizedMatch } from '@/lib/jobs/with-personalized-match';
import { pagination } from '@/lib/jobs/search-params';
import { parseSavedParams, type SavedState } from '@/lib/jobs/saved-params';
import type { SavedJobItem } from '@/lib/types';

export type { SavedJobItem } from '@/lib/types';

export async function getSavedJobs(state: SavedState = parseSavedParams({})) {
  const failure = (error: string) => ({ jobs: [] as SavedJobItem[], count: 0, page: state.page, totalPages: 1, error });
  try {
    const claims = await getClaims();
    if (!claims?.sub) return failure('You must be signed in to view saved jobs.');
    const supabase = await createClient();

    // Inner join excludes inaccessible/deleted jobs BEFORE count and pagination.
    // The authenticated client applies RLS to both actions and their related jobs.
    const query = (head = false) => supabase.from('job_actions')
      .select('created_at, job:jobs!inner(*)', { count: 'exact', head })
      .eq('user_id', claims.sub).eq('action', 'saved');
    const { count, error: countError } = await query(true);
    if (countError) return failure('Failed to load saved jobs. Please try again.');
    const total = count ?? 0;
    const bounds = pagination(state.page, total);
    if (!total) return { jobs: [] as SavedJobItem[], count: 0, page: 1, totalPages: 1, error: null };

    // Sort the complete visible set, then page; never sort only the loaded page.
    const column = state.sort === 'company' ? 'job(company)' : state.sort === 'title' ? 'job(title)' : 'created_at';
    const { data, error } = await query()
      .order(column, { ascending: state.direction === 'asc' })
      .order('job_id', { ascending: false })
      .range(bounds.from, bounds.to);
    if (error) return failure('Failed to load saved jobs. Please try again.');
    const jobs = (data ?? []).map(item => {
      const row = item as unknown as { created_at: string; job: Record<string, unknown> };
      return { ...mapDbToJob(row.job), savedAt: row.created_at };
    });
    return {
      jobs: await withPersonalizedMatch(jobs),
      count: total, page: bounds.page, totalPages: bounds.totalPages, error: null,
    };
  } catch {
    return failure('Unexpected error loading saved jobs.');
  }
}
