import { getSkippedJobs } from '@/lib/supabase/skipped';
import SkippedClient from './skipped-client';

export default async function SkippedPage() {
  const { jobs, error } = await getSkippedJobs();
  return <SkippedClient initialJobs={jobs} initialError={error} />;
}
