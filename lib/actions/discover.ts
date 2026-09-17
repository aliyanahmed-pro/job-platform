'use server';

import { createClient } from '@/lib/supabase/server';
import { getClaims } from '@/lib/auth/claims';
import type { JobAction } from '@/lib/types';

export async function saveJobAction(jobId: string, action: JobAction) {
  const claims = await getClaims();
  if (!claims || !claims.sub) {
    return { error: 'You must be signed in to perform this action.' };
  }

  if (action !== 'saved' && action !== 'passed') return { error: 'Invalid job action.' };
  const userId = claims.sub;

  // Verify the job exists and is accessible to the current user
  const supabase = await createClient();
  const { data: jobRow, error: jobRowError } = await supabase
    .from('jobs')
    .select('id, created_by_user_id')
    .eq('id', jobId)
    .single();

  if (jobRowError || !jobRow) {
    return { error: 'Job not found or not accessible.' };
  }

  const jobData = jobRow as Record<string, unknown>;
  if (jobData.created_by_user_id !== null && jobData.created_by_user_id !== userId) {
    return { error: 'You are not authorized to act on this job.' };
  }

  // Upsert the job action — the unique(user_id, job_id) constraint
  // ensures switching from saved → passed (or vice versa) updates in place
  const { error: actionError } = await supabase
    .from('job_actions')
    .upsert(
      {
        user_id: userId,
        job_id: jobId,
        action,
      },
      {
        onConflict: 'user_id,job_id',
      },
    )
    .select()
    .single();

  if (actionError) {
    return { error: 'Failed to save your action. Please try again.' };
  }

  return { success: true };
}

export async function unsaveJobAction(jobId: string) {
  const claims = await getClaims();
  if (!claims || !claims.sub) {
    return { error: 'You must be signed in to perform this action.' };
  }
  const userId = claims.sub;

  const supabase = await createClient();
  const { error } = await supabase
    .from('job_actions')
    .delete()
    .eq('user_id', userId)
    .eq('job_id', jobId)
    .eq('action', 'saved');

  if (error) {
    return { error: 'Failed to unsave the job. Please try again.' };
  }
  return { success: true };
}

export async function undoPassAction(jobId: string) {
  const claims = await getClaims();
  if (!claims || !claims.sub) {
    return { error: 'You must be signed in to perform this action.' };
  }
  const userId = claims.sub;

  const supabase = await createClient();
  const { error } = await supabase
    .from('job_actions')
    .delete()
    .eq('user_id', userId)
    .eq('job_id', jobId)
    .eq('action', 'passed');

  if (error) {
    return { error: 'Failed to restore the job. Please try again.' };
  }
  return { success: true };
}

export async function getMyJobActions() {
  const claims = await getClaims();
  if (!claims || !claims.sub) {
    return { actionedIds: [], error: null };
  }

  const userId = claims.sub;
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('job_actions')
    .select('job_id, action')
    .eq('user_id', userId);

  if (error) {
    return { actionedIds: [], error: 'Failed to load your actions.' };
  }

  const actionedIds = new Set((data ?? []).map((row) => row.job_id as string));
  return { actionedIds, error: null };
}
