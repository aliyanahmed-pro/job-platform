'use server';

import { createClient } from '@/lib/supabase/server';
import { getClaims } from '@/lib/auth/claims';
import type { ApplicationStatus } from '@/lib/types';
import { revalidatePath } from 'next/cache';
import { isApplicationStatus, isUuid, validateNotes, validateCommunication } from '@/lib/applications/validation';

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
    if (!isApplicationStatus(form.status)) {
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
    const validatedNotes = validateNotes(form.notes ?? '');
    if (validatedNotes.error) return { error: validatedNotes.error };
    const notes = validatedNotes.notes;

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


type ActionResult = { success?: boolean; error?: string };

function refreshApplication(id: string) {
  revalidatePath('/applications');
  revalidatePath('/applications/' + id);
}

async function updateOwnedApplication(applicationId: string, patch: { status?: ApplicationStatus; notes?: string | null }): Promise<ActionResult> {
  try {
    const claims = await getClaims();
    if (!claims?.sub) return { error: 'You must be signed in to update applications.' };
    if (!isUuid(applicationId)) return { error: 'Application not found or not accessible.' };
    const supabase = await createClient();
    // The returned row proves an update actually occurred. RLS also checks job visibility.
    const { data, error } = await supabase.from('applications').update(patch)
      .eq('id', applicationId).eq('user_id', claims.sub).select('id').maybeSingle();
    if (error || !data) return { error: 'Unable to update application. It may no longer be accessible.' };
    refreshApplication(applicationId);
    return { success: true };
  } catch {
    return { error: 'Unable to update application. Please try again.' };
  }
}

export async function updateApplicationStatus(applicationId: string, status: string): Promise<ActionResult> {
  if (!isApplicationStatus(status)) return { error: 'Invalid status.' };
  return updateOwnedApplication(applicationId, { status });
}

export async function updateApplicationNotes(applicationId: string, notes: string): Promise<ActionResult> {
  const validated = validateNotes(notes);
  if (validated.error) return { error: validated.error };
  return updateOwnedApplication(applicationId, { notes: validated.notes });
}

export async function addApplicationCommunication(applicationId: string, form: FormData): Promise<ActionResult> {
  try {
    const claims = await getClaims();
    if (!claims?.sub) return { error: 'You must be signed in to log communications.' };
    if (!isUuid(applicationId)) return { error: 'Application not found or not accessible.' };
    const validated = validateCommunication(form);
    if (validated.error) return { error: validated.error };
    const supabase = await createClient();
    const { data: application, error: applicationError } = await supabase.from('applications')
      .select('id').eq('id', applicationId).eq('user_id', claims.sub).maybeSingle();
    if (applicationError || !application) return { error: 'Application not found or not accessible.' };
    // Only explicit validated fields are inserted. RLS rechecks the relationship at write time.
    const { data, error } = await supabase.from('application_communications').insert({
      ...validated.entry, application_id: applicationId, user_id: claims.sub,
    }).select('id').maybeSingle();
    if (error || !data) return { error: 'Unable to log communication. Please try again.' };
    refreshApplication(applicationId);
    return { success: true };
  } catch {
    return { error: 'Unable to log communication. Please try again.' };
  }
}

export async function deleteApplicationCommunication(applicationId: string, communicationId: string): Promise<ActionResult> {
  try {
    const claims = await getClaims();
    if (!claims?.sub) return { error: 'You must be signed in to delete communications.' };
    if (!isUuid(applicationId) || !isUuid(communicationId)) return { error: 'Communication not found or not accessible.' };
    const supabase = await createClient();
    const { data: application, error: applicationError } = await supabase.from('applications')
      .select('id').eq('id', applicationId).eq('user_id', claims.sub).maybeSingle();
    if (applicationError || !application) return { error: 'Application not found or not accessible.' };
    const { data, error } = await supabase.from('application_communications').delete()
      .eq('id', communicationId).eq('application_id', applicationId).eq('user_id', claims.sub)
      .select('id').maybeSingle();
    if (error || !data) return { error: 'Communication not found or not accessible.' };
    refreshApplication(applicationId);
    return { success: true };
  } catch {
    return { error: 'Unable to delete communication. Please try again.' };
  }
}
