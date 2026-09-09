import { createClient } from '@/lib/supabase/server';
import { getClaims } from '@/lib/auth/claims';
import type { Job } from '@/lib/types';

function mapDbToJob(row: Record<string, unknown>): Job {
  return {
    id: (row.id as string) ?? '',
    title: (row.title as string) ?? '',
    company: (row.company as string) ?? '',
    companyLogo: (row.company_logo as string) ?? undefined,
    location: (row.location as string) ?? '',
    salaryMin: (row.salary_min as number) ?? undefined,
    salaryMax: (row.salary_max as number) ?? undefined,
    jobType: ((row.job_type as string) ?? 'full_time') as Job['jobType'],
    experienceLevel: ((row.experience_level as string) ?? '') as Job['experienceLevel'],
    workMode: ((row.work_mode as string) ?? 'remote') as Job['workMode'],
    description: (row.description as string) ?? '',
    requirements: [],
    postedAt: (row.created_at as string) ?? new Date().toISOString(),
    source: ((row.source as string) ?? 'curated') as Job['source'],
    createdByUserId: (row.created_by_user_id as string) ?? undefined,
    matchScore: (row.match_score as number) ?? undefined,
  };
}

export async function getDiscoverJobs(): Promise<{ jobs: Job[]; error: string | null }> {
  try {
    const claims = await getClaims();
    const userId = claims?.sub ?? null;

    if (!userId) {
      return { jobs: [], error: 'You must be signed in to discover jobs.' };
    }

    const supabase = await createClient();
    const { data, error: dbError } = await supabase
      .from('jobs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(50);

    if (dbError) {
      return { jobs: [], error: 'Failed to load jobs. Please try again.' };
    }

    if (!data || data.length === 0) {
      return { jobs: [], error: null };
    }

    const jobs = data.map((row) => mapDbToJob(row as Record<string, unknown>));
    return { jobs, error: null };
  } catch {
    return { jobs: [], error: 'Unexpected error loading jobs.' };
  }
}
