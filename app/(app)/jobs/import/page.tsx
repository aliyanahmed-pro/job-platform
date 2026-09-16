import { redirect } from 'next/navigation';
import { getClaims } from '@/lib/auth/claims';
import { JobEntryForm } from '../job-entry-form';

export default async function ImportJobsPage() {
  const claims = await getClaims();
  if (!claims?.sub) redirect('/login');
  return <JobEntryForm mode="paste" />;
}
