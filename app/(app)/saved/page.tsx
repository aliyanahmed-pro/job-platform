import { getSavedJobs } from '@/lib/supabase/saved';
import SavedClient from './saved-client';

export default async function SavedPage() {
  const { jobs, error } = await getSavedJobs();
  return <SavedClient initialJobs={jobs} initialError={error} />;
}
