import { createClient } from '@/lib/supabase/server';
import { getClaims } from '@/lib/auth/claims';
import { mapDbToJob } from './discover';
import { mapApplication, mapCommunication } from '@/lib/applications/mappers';
import { isUuid } from '@/lib/applications/validation';
import type { Application, ApplicationCommunication, Job } from '@/lib/types';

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
      return mapApplication(row, jobId ? jobMap.get(jobId) : undefined);
    });

    return { applications, error: null };
  } catch {
    return { applications: [], error: 'Unexpected error loading applications.' };
  }
}

export interface ApplicationDetailResult {
  application: Application | null;
  communications: ApplicationCommunication[];
  communicationsError: string | null;
  error: string | null;
  unauthenticated: boolean;
}

export async function getApplicationDetail(id: string): Promise<ApplicationDetailResult> {
  const empty: ApplicationDetailResult = {
    application: null, communications: [], communicationsError: null, error: null, unauthenticated: false,
  };
  try {
    const claims = await getClaims();
    if (!claims?.sub) return { ...empty, unauthenticated: true };
    if (!isUuid(id)) return empty;
    const supabase = await createClient();
    const { data, error } = await supabase.from('applications')
      .select('*, job:jobs(*)')
      .eq('id', id)
      .eq('user_id', claims.sub)
      .maybeSingle();
    if (error) return { ...empty, error: 'Unable to load application. Please try again.' };
    if (!data) return empty;
    const row = data as Record<string, unknown>;
    const job = row.job && typeof row.job === 'object'
      ? mapDbToJob(row.job as Record<string, unknown>) : undefined;
    const application = mapApplication(row, job);
    const { data: communications, error: communicationError } = await supabase
      .from('application_communications').select('*')
      .eq('application_id', id).eq('user_id', claims.sub)
      .order('communication_date', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false })
      .order('id', { ascending: false });
    return {
      ...empty, application,
      communications: communicationError ? [] : (communications ?? []).map(row => mapCommunication(row)),
      communicationsError: communicationError ? 'Unable to load communication history. Please try again.' : null,
    };
  } catch {
    return { ...empty, error: 'Unable to load application. Please try again.' };
  }
}
