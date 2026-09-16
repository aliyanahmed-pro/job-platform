import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getApplicationDetail } from '@/lib/supabase/applications';
import ApplicationDetailClient from './application-detail-client';

export default async function ApplicationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const result = await getApplicationDetail(id);
  if (result.unauthenticated) redirect('/login');
  if (result.error) {
    return <div className="space-y-4">
      <Link href="/applications" className="text-sm text-indigo-600">Back to applications</Link>
      <p role="alert">{result.error}</p>
    </div>;
  }
  if (!result.application) notFound();
  return <ApplicationDetailClient application={result.application}
    communications={result.communications} communicationsError={result.communicationsError} />;
}
