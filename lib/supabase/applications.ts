import { createClient } from '@/lib/supabase/server';
import { getClaims } from '@/lib/auth/claims';
import { mapDbToJob } from './discover';
import type { Application, Job, ApplicationStatus } from '@/lib/types';

export interface ApplicationItem extends Application {
  job?: Job;
}

export async function getApplications() {
  try {
    const claims = await getClaims();
    const userId = claims?.sub ?? null;

    if (!userId) {
      return { applications: [], error: 'You must be signed in to view applications.' };
    }

    const supabase = await createClient();

    const { data: appData, error: appError } = await supabase
      .from('applications')
      .select('*')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false });

    if (appError) {
      console.error('Failed to load applications:', appError.message);
      return { applications: [], error: 'Failed to load applications. Please try again.' };
    }

    if (!appData || appData.length === 0) {
      return { applications: [], error: null };
    }

    // Load related jobs for applications that reference a job
    const jobIds = (appData ?? [])
      .map((row) => (row.job_id as string | null))
      .filter((id): id is string => !!id);

    const jobMap = new Map<string, Job>();
    if (jobIds.length > 0) {
      const { data: jobData, error: jobError } = await supabase
        .from('jobs')
        .select('*, created_by_user_id')
        .in('id', jobIds);

      if (!jobError && jobData) {
        for (const row of jobData) {
          jobMap.set((row as Record<string, unknown>).id as string, mapDbToJob(row as Record<string, unknown>));
        }
      } else if (jobError) {
        console.error('Failed to load related jobs:', jobError.message);
      }
    }

    const applications: ApplicationItem[] = (appData ?? []).map((row) => {
      const jobId = row.job_id as string | null;
      const app = {
        id: (row.id as string) ?? '',
        userId: (row.user_id as string) ?? '',
        jobId: jobId ?? '',
        job: jobId ? jobMap.get(jobId) : undefined,
        appliedAt: (row.applied_at as string) ?? new Date().toISOString(),
        status: (row.status as ApplicationStatus) ?? 'wishlist',
        notes: (row.notes as string) ?? '',
        externalApplyUrl: (row.external_apply_url as string) ?? undefined,
        aiResumeTailoring: (row.ai_resume_tailoring as string) ?? undefined,
        aiCoverLetterDraft: (row.ai_cover_letter_draft as string) ?? undefined,
        createdAt: (row.created_at as string) ?? new Date().toISOString(),
        updatedAt: (row.updated_at as string) ?? new Date().toISOString(),
      };
      return app;
    });

    return { applications, error: null };
  } catch {
    return { applications: [], error: 'Unexpected error loading applications.' };
  }
}
