import { getApplications } from '@/lib/supabase/applications';
import ApplicationsClient from './applications-client';

export default async function ApplicationsPage() {
  const { applications, error } = await getApplications();
  return <ApplicationsClient initialApplications={applications} initialError={error} />;
}
