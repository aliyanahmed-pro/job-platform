import { createClient } from '@/lib/supabase/server';
import { getClaims } from '@/lib/auth/claims';
import { withPersonalizedMatch } from '@/lib/jobs/with-personalized-match';
import { mapDbToJob } from './discover';
import { literalPattern, pagination, textSearchExpression, type SearchState } from '@/lib/jobs/search-params';

export async function getSearchJobs(filters: SearchState) {
  const failure = (error: string) => ({ jobs: [], count: 0, page: filters.page, totalPages: 1, error });
  try {
    const claims = await getClaims();
    if (!claims?.sub) return failure('You must be signed in to search jobs.');

    const supabase = await createClient();
    const now = new Date();
    // Both queries use the authenticated SSR client and identical filters.
    // RLS alone determines visible ownership; no browser-supplied user ID.
    const filteredQuery = (head = false) => {
      let query = supabase.from('jobs').select('*', { count: 'exact', head });
      if (filters.q) query = query.or(textSearchExpression(filters.q));
      if (filters.location) query = query.filter('location', 'imatch', literalPattern(filters.location));
      if (filters.company) query = query.filter('company', 'imatch', literalPattern(filters.company));
      if (filters.jobType.length) query = query.in('job_type', filters.jobType);
      if (filters.workMode.length) query = query.in('work_mode', filters.workMode);
      if (filters.experience.length) query = query.in('experience_level', filters.experience);
      // Preserve the UI's disclosed salary range semantics.
      if (filters.salaryMin !== undefined) query = query.gte('salary_min', filters.salaryMin);
      if (filters.salaryMax !== undefined) query = query.lte('salary_max', filters.salaryMax);
      if (filters.postedWithin) {
        const days = { '24h': 1, '7d': 7, '30d': 30 }[filters.postedWithin];
        query = query.gte('posted_at', new Date(now.getTime() - days * 86400000).toISOString())
          .lte('posted_at', now.toISOString());
      }
      return query;
    };

    // Count first so out-of-range pages never issue invalid offsets.
    const { count, error: countError } = await filteredQuery(true);
    if (countError) return failure('Failed to load jobs. Please try again.');
    const total = count ?? 0;
    const bounds = pagination(filters.page, total);
    if (!total) return { jobs: [], count: 0, page: 1, totalPages: 1, error: null };
    const { data, error } = await filteredQuery()
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(bounds.from, bounds.to);
    if (error) return failure('Failed to load jobs. Please try again.');
    return {
      jobs: await withPersonalizedMatch((data ?? []).map(row => mapDbToJob(row as Record<string, unknown>))),
      count: total, page: bounds.page, totalPages: bounds.totalPages, error: null,
    };
  } catch {
    return failure('Unexpected error loading jobs.');
  }
}
