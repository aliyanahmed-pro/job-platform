import { createClient } from '@/lib/supabase/server';
import { getClaims } from '@/lib/auth/claims';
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
    postedAt: (row.created_at as string) ?? new Date().toISOString(),
    source: ((row.source as string) ?? 'curated') as Job['source'],
    createdByUserId: (row.created_by_user_id as string) ?? undefined,
    matchScore: (row.match_score as number) ?? undefined,
  };
}

export { mapDbToJob };

export async function getDiscoverJobs() {
  try {
    const claims = await getClaims();
    const userId = claims?.sub ?? null;

    if (!userId) {
      return { jobs: [], actionedIds: new Set<string>(), error: 'You must be signed in to discover jobs.' };
    }

    const supabase = await createClient();

    // Load the current user's existing job_actions so we can exclude them from Discover
    const { data: actionsData, error: actionsError } = await supabase
      .from('job_actions')
      .select('job_id')
      .eq('user_id', userId);

    if (actionsError) {
      // Don't block discovery if loading actions fails — just log and continue
      console.error('Failed to load job actions:', actionsError.message);
    }

    const actionedIds = new Set<string>(
      (actionsData ?? []).map((row) => row.job_id as string),
    );

    // Fetch only jobs the user hasn't acted on
    // Since actionedIds contains job_ids from job_actions, we exclude them
    // Using a raw query for NOT IN with UUID array since Supabase JS doesn't support
    // NOT IN natively with array types in all versions
    const { data, error: dbError } = await supabase
      .from('jobs')
      .select('*, created_by_user_id')
      .order('created_at', { ascending: false })
      .limit(50);

    if (dbError) {
      return { jobs: [], actionedIds: new Set<string>(), error: 'Failed to load jobs. Please try again.' };
    }

    if (!data || data.length === 0) {
      return { jobs: [], actionedIds, error: null };
    }

    // Filter out acted jobs on the server side
    const jobs = data
      .filter((row) => !actionedIds.has((row as Record<string, unknown>).id as string))
      .map((row) => mapDbToJob(row as Record<string, unknown>));

    return { jobs, actionedIds, error: null };
  } catch {
    return { jobs: [], actionedIds: new Set<string>(), error: 'Unexpected error loading jobs.' };
  }
}
