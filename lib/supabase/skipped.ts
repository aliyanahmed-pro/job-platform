import { createClient } from '@/lib/supabase/server';
import { getClaims } from '@/lib/auth/claims';
import { mapDbToJob } from './discover';
import type { Job } from '@/lib/types';

export interface SkippedJobItem extends Job {
  passedAt: string;
}

export async function getSkippedJobs() {
  try {
    const claims = await getClaims();
    const userId = claims?.sub ?? null;

    if (!userId) {
      return { jobs: [], error: 'You must be signed in to view skipped jobs.' };
    }

    const supabase = await createClient();

    // Load passed actions for the current user only
    const { data: actionData, error: actionError } = await supabase
      .from('job_actions')
      .select('job_id, created_at')
      .eq('user_id', userId)
      .eq('action', 'passed')
      .order('created_at', { ascending: false });

    if (actionError) {
      console.error('Failed to load skipped actions:', actionError.message);
      return { jobs: [], error: 'Failed to load skipped jobs. Please try again.' };
    }

    if (!actionData || actionData.length === 0) {
      return { jobs: [], error: null };
    }

    const jobIds = actionData.map((row) => row.job_id as string);

    // Load related jobs through RLS — only jobs visible to the current user
    const { data: jobData, error: jobError } = await supabase
      .from('jobs')
      .select('*, created_by_user_id')
      .in('id', jobIds);

    if (jobError) {
      console.error('Failed to load skipped jobs:', jobError.message);
      return { jobs: [], error: 'Failed to load skipped jobs. Please try again.' };
    }

    const passedMap = new Map<string, string>();
    for (const row of actionData) {
      passedMap.set(row.job_id as string, row.created_at as string);
    }

    const jobs: SkippedJobItem[] = (jobData ?? [])
      .filter((row) => passedMap.has((row as Record<string, unknown>).id as string))
      .map((row) => {
        const job = mapDbToJob(row as Record<string, unknown>);
        const passedAt = passedMap.get(job.id) ?? new Date().toISOString();
        return { ...job, passedAt };
      })
      .sort((a, b) => new Date(b.passedAt).getTime() - new Date(a.passedAt).getTime());

    return { jobs, error: null };
  } catch {
    return { jobs: [], error: 'Unexpected error loading skipped jobs.' };
  }
}
