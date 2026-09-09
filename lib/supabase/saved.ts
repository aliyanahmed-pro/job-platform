import { createClient } from '@/lib/supabase/server';
import { getClaims } from '@/lib/auth/claims';
import { mapDbToJob } from './discover';
import type { Job } from '@/lib/types';

export interface SavedJobItem extends Job {
  savedAt: string;
}

export async function getSavedJobs() {
  try {
    const claims = await getClaims();
    const userId = claims?.sub ?? null;

    if (!userId) {
      return { jobs: [], error: 'You must be signed in to view saved jobs.' };
    }

    const supabase = await createClient();

    // Load saved actions for current user
    const { data: actionData, error: actionError } = await supabase
      .from('job_actions')
      .select('job_id, created_at')
      .eq('user_id', userId)
      .eq('action', 'saved')
      .order('created_at', { ascending: false });

    if (actionError) {
      console.error('Failed to load saved actions:', actionError.message);
      return { jobs: [], error: 'Failed to load saved jobs. Please try again.' };
    }

    if (!actionData || actionData.length === 0) {
      return { jobs: [], error: null };
    }

    const jobIds = actionData.map((row) => (row.job_id as string));

    // Load related jobs (RLS ensures only visible jobs are returned)
    const { data: jobData, error: jobError } = await supabase
      .from('jobs')
      .select('*, created_by_user_id')
      .in('id', jobIds); // in() is allowed by Supabase JS; RLS filters

    if (jobError) {
      console.error('Failed to load saved jobs:', jobError.message);
      return { jobs: [], error: 'Failed to load saved jobs. Please try again.' };
    }

    const savedMap = new Map<string, string>();
    for (const row of actionData) {
      savedMap.set(row.job_id as string, (row.created_at as string));
    }

    const jobs: SavedJobItem[] = (jobData ?? [])
      .filter((row) => savedMap.has((row as Record<string, unknown>).id as string))
      .map((row) => {
        const job = mapDbToJob(row as Record<string, unknown>);
        const savedAt = savedMap.get(job.id) ?? new Date().toISOString();
        return { ...job, savedAt };
      })
      .sort((a, b) => new Date(b.savedAt).getTime() - new Date(a.savedAt).getTime());

    return { jobs, error: null };
  } catch {
    return { jobs: [], error: 'Unexpected error loading saved jobs.' };
  }
}
