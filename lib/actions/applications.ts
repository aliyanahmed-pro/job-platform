'use server';

import { createClient } from '@/lib/supabase/server';
import { getClaims } from '@/lib/auth/claims';
import type { ApplicationStatus } from '@/lib/types';

const STATUS_OPTIONS: ApplicationStatus[] = [
  'wishlist', 'applied', 'interview', 'offer', 'hired', 'rejected', 'no_response', 'withdrawn',
];

export interface CreateApplicationFormData {
  jobId: string;
  status: string;
  appliedAt: string | null;
  notes: string | null;
}

export async function createApplicationAction(form: CreateApplicationFormData) {
  try {
    const claims = await getClaims();
    if (!claims || !claims.sub) {
      return { error: 'You must be signed in to create an application.' };
    }
    const userId = claims.sub;

    // Validate status server-side
    if (!STATUS_OPTIONS.includes(form.status as ApplicationStatus)) {
      return { error: 'Invalid status selected.' };
    }

    const status = form.status as ApplicationStatus;

    // Validate the referenced job is accessible to the authenticated user
    // RLS on jobs ensures curated (created_by_user_id IS NULL) + user's own imports
    const supabase = await createClient();

    // Verify the referenced job is accessible to the authenticated user.
    // RLS on public.jobs restricts visibility to:
    //   curated jobs (created_by_user_id IS NULL) + user's own imports.
    // Since we use the authenticated SSR client, RLS applies automatically.
    const { data: jobRow, error: jobError } = await supabase
      .from('jobs')
      .select('id')
      .eq('id', form.jobId)
      .single();

    if (jobError || !jobRow) {
      return { error: 'Job not found or not accessible.' };
    }

    // Normalize appliedAt: blank / whitespace → null; status wishlist → null; otherwise validate
    let appliedAt: string | null = form.appliedAt?.trim() || null;
    if (appliedAt) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(appliedAt)) {
        return { error: 'Applied date must be in YYYY-MM-DD format.' };
      }
      const [yearStr, monthStr, dayStr] = appliedAt.split('-');
      const year = parseInt(yearStr, 10);
      const month = parseInt(monthStr, 10);
      const day = parseInt(dayStr, 10);
      if (
        month < 1 || month > 12 ||
        day < 1 || day > 31 ||
        year < 1900 || year > 2100
      ) {
        return { error: 'Invalid applied date.' };
      }
      // Verify it is a real calendar date (e.g., reject 2023-02-30)
      const d = new Date(year, month - 1, day);
      if (
        d.getFullYear() !== year ||
        d.getMonth() !== month - 1 ||
        d.getDate() !== day
      ) {
        return { error: 'Invalid applied date.' };
      }
    }

    // Force appliedAt to null for wishlist (no applied date for wishlist)
    if (status === 'wishlist') {
      appliedAt = null;
    }
    // Final guard: any remaining empty/whitespace string to null
    if (appliedAt === '') {
      appliedAt = null;
    }

    // Trim/sanitize notes
    const notes = (form.notes ?? '').trim() || null;

    // Insert using normal authenticated Supabase client; RLS handles ownership
    const { error: insertError } = await supabase
      .from('applications')
      .insert({
        user_id: userId,
        job_id: form.jobId,
        status,
        applied_at: appliedAt,
        notes,
      });

    if (insertError) {
      // Unique constraint violation (23505): duplicate application
      if (insertError.code === '23505') {
        return { error: 'You already have an application for this job.' };
      }
      console.error('Insert application error:', insertError.message);
      return { error: 'Failed to create application. Please try again.' };
    }

    return { success: true };
  } catch {
    return { error: 'Unexpected error creating application.' };
  }
}

export async function updateApplicationStatus(applicationId: string, status: string) {
  const claims = await getClaims();
  if (!claims || !claims.sub) {
    return { error: 'You must be signed in to update applications.' };
  }

  if (!STATUS_OPTIONS.includes(status as ApplicationStatus)) {
    return { error: 'Invalid status.' };
  }

  const userId = claims.sub;
  const supabase = await createClient();

  // Verify this application belongs to the user before updating
  const { data: existing, error: verifyError } = await supabase
    .from('applications')
    .select('id, user_id')
    .eq('id', applicationId)
    .eq('user_id', userId)
    .single();

  if (verifyError || !existing) {
    return { error: 'Application not found or not authorized.' };
  }

  const { error } = await supabase
    .from('applications')
    .update({ status: status as ApplicationStatus, updated_at: new Date().toISOString() })
    .eq('id', applicationId)
    .eq('user_id', userId);

  if (error) {
    return { error: 'Failed to update status. Please try again.' };
  }

  return { success: true };
}
