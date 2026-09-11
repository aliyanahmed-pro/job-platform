'use server';

import { createClient } from '@/lib/supabase/server';
import { getClaims } from '@/lib/auth/claims';
import type { ApplicationStatus } from '@/lib/types';

const STATUS_OPTIONS: ApplicationStatus[] = [
  'wishlist', 'applied', 'interview', 'offer', 'hired', 'rejected', 'no_response', 'withdrawn',
];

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
