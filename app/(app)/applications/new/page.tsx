import { getClaims } from '@/lib/auth/claims';
import { createClient } from '@/lib/supabase/server';
import { mapDbToJob } from '@/lib/supabase/discover';
import type { Job } from '@/lib/types';
import NewApplicationForm from './new-application-client';

export async function getJobsForApplication(): Promise<Job[]> {
  try {
    const claims = await getClaims();
    const userId = claims?.sub ?? null;

    if (!userId) {
      return [];
    }

    const supabase = await createClient();

    const { data: jobData, error: jobError } = await supabase
      .from('jobs')
      .select('*, created_by_user_id')
      .order('created_at', { ascending: false });

    if (jobError) {
      console.error('Failed to load jobs for application:', jobError.message);
      return [];
    }

    if (!jobData || jobData.length === 0) {
      return [];
    }

    return jobData.map((row) => mapDbToJob(row as Record<string, unknown>));
  } catch {
    return [];
  }
}

export default async function NewApplicationPage() {
  const jobs = await getJobsForApplication();
  return <NewApplicationForm jobs={jobs} />;
}
