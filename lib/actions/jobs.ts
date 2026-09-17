'use server';

import { createClient } from '@/lib/supabase/server';
import { getClaims } from '@/lib/auth/claims';
import { revalidatePath } from 'next/cache';
import { validateJob, type CreateJobFormData } from '@/lib/jobs/validation';

export type { CreateJobFormData } from '@/lib/jobs/validation';

// These entry points fix the source on the server, independently of browser input.
export async function createJobAction(form: CreateJobFormData) {
  return insertOwnedJob(form, 'user_manual');
}

export async function importPastedJobAction(form: CreateJobFormData) {
  return insertOwnedJob(form, 'user_pasted');
}

async function insertOwnedJob(form: CreateJobFormData, source: 'user_manual' | 'user_pasted') {
  try {
    const claims = await getClaims();
    if (!claims || !claims.sub) {
      return { error: 'You must be signed in to add a job.' };
    }
    const userId = claims.sub;

    const validated = validateJob(form, source);
    if (validated.error) return { error: validated.error };

    const supabase = await createClient();

    // Force source and owner server-side — never trust browser

    const { data, error: insertError } = await supabase
      .from('jobs')
      .insert({
        ...validated.job,
        source,
        created_by_user_id: userId,
        match_score: null,
      })
      .select('id')
      .single();

    if (insertError) {
      console.error('Insert job error:', insertError.message);
      return { error: 'Failed to save the job. Please try again.' };
    }

    if (!data || !data.id) {
      return { error: 'Failed to create job. No ID returned.' };
    }

    revalidatePath('/search');
    revalidatePath('/discover');
    return { success: true, jobId: data.id as string };
  } catch {
    return { error: 'Unexpected error creating job.' };
  }
}
