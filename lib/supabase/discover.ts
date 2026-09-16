import { createClient } from '@/lib/supabase/server';
import { getClaims } from '@/lib/auth/claims';
import { parseDiscoverParams } from '@/lib/jobs/discover-params';
import { literalPattern, type SearchParams } from '@/lib/jobs/search-params';
import type { Job } from '@/lib/types';

function normalizeJobType(raw: string): Job['jobType'] {
  const s = (raw ?? '').toLowerCase().replace(/[-\s]/g, '_').trim();
  if (s === 'full_time' || s === 'fulltime') return 'full_time';
  if (s === 'part_time' || s === 'parttime') return 'part_time';
  if (s === 'contract') return 'contract';
  if (s === 'internship') return 'internship';
  return 'full_time';
}

function normalizeWorkMode(raw: string): Job['workMode'] {
  const s = (raw ?? '').toLowerCase().replace(/[-\s]/g, '').trim();
  if (s === 'remote') return 'remote';
  if (s === 'hybrid') return 'hybrid';
  if (s === 'onsite' || s === 'on_site') return 'onsite';
  return 'remote';
}

function normalizeExperienceLevel(raw: string): Job['experienceLevel'] {
  const s = (raw ?? '').toLowerCase().trim();
  if (s === 'entry' || s === 'entry_level') return 'entry';
  if (s === 'mid' || s === 'mid_level') return 'mid';
  if (s === 'senior') return 'senior';
  if (s === 'lead' || s === 'lead_principal' || s === 'principal') return 'lead';
  return 'entry';
}

function mapDbToJob(row: Record<string, unknown>): Job {
  return {
    id: (row.id as string) ?? '',
    title: (row.title as string) ?? '',
    company: (row.company as string) ?? '',
    companyLogo: (row.company_logo as string) ?? undefined,
    location: (row.location as string) ?? '',
    salaryMin: (row.salary_min as number) ?? undefined,
    salaryMax: (row.salary_max as number) ?? undefined,
    jobType: normalizeJobType(row.job_type as string),
    experienceLevel: normalizeExperienceLevel(row.experience_level as string),
    workMode: normalizeWorkMode(row.work_mode as string),
    description: (row.description as string) ?? '',
    requirements: [],
    postedAt: (row.posted_at as string | null) ?? null,
    source: ((row.source as string) ?? 'curated') as Job['source'],
    createdByUserId: (row.created_by_user_id as string) ?? undefined,
    matchScore: (row.match_score as number) ?? undefined,
  };
}

export { mapDbToJob };

export async function getDiscoverJobs(params: SearchParams = {}) {
  try {
    const claims = await getClaims();
    const userId = claims?.sub ?? null;

    if (!userId) {
      return { jobs: [], actionedIds: new Set<string>(), error: 'You must be signed in to discover jobs.' };
    }

    const supabase = await createClient();

    // Anti-join this user's actions BEFORE limiting; RLS governs both tables.
    // No action-history download or growing NOT IN list is needed.
    const filters = parseDiscoverParams(params);
    let query = supabase
      .from('jobs')
      .select('*, created_by_user_id, discover_actions:job_actions()')
      .eq('discover_actions.user_id', userId)
      .is('discover_actions', null);
    if (filters.location) query = query.filter('location', 'imatch', literalPattern(filters.location));
    if (filters.workMode.length) query = query.in('work_mode', filters.workMode);
    if (filters.jobType.length) query = query.in('job_type', filters.jobType);
    if (filters.experience.length) query = query.in('experience_level', filters.experience);
    if (filters.salaryMin !== undefined) query = query.gte('salary_min', filters.salaryMin);
    if (filters.salaryMax !== undefined) query = query.lte('salary_max', filters.salaryMax);
    if (filters.postedWithin) {
      const now = new Date();
      const days = { '24h': 1, '7d': 7, '30d': 30 }[filters.postedWithin];
      query = query.gte('posted_at', new Date(now.getTime() - days * 86400000).toISOString()).lte('posted_at', now.toISOString());
    }
    const { data, error: dbError } = await query
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(50);

    // Returned jobs are already unacted; retain the existing caller contract.
    const actionedIds = new Set<string>();

    if (dbError) {
      return { jobs: [], actionedIds: new Set<string>(), error: 'Failed to load jobs. Please try again.' };
    }

    if (!data || data.length === 0) {
      return { jobs: [], actionedIds, error: null };
    }

    const jobs = data.map((row) => mapDbToJob(row as Record<string, unknown>));

    return { jobs, actionedIds, error: null };
  } catch {
    return { jobs: [], actionedIds: new Set<string>(), error: 'Unexpected error loading jobs.' };
  }
}
