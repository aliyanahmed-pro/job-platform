import { redirect } from 'next/navigation';
import { getClaims } from '@/lib/auth/claims';
import { JobEntryForm } from '../job-entry-form';
import { CsvImportForm } from './csv-import-form';

export default async function ImportJobsPage() {
  const claims = await getClaims();
  if (!claims?.sub) redirect('/login');
  return (
    <div className="flex flex-col gap-8">
      <JobEntryForm mode="paste" />
      <CsvImportForm />
    </div>
  );
}
