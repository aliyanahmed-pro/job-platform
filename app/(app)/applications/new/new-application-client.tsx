'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { createApplicationAction } from '@/lib/actions/applications';
import type { Job, ApplicationStatus } from '@/lib/types';

const STATUS_OPTIONS: ApplicationStatus[] = [
  'wishlist', 'applied', 'interview', 'offer', 'hired', 'rejected', 'no_response', 'withdrawn',
];

const STATUS_LABELS: Record<ApplicationStatus, string> = {
  wishlist: 'Wishlist', applied: 'Applied', interview: 'Interview',
  offer: 'Offer', hired: 'Hired', rejected: 'Rejected',
  no_response: 'No Response', withdrawn: 'Withdrawn',
};

interface NewApplicationFormProps {
  jobs: Job[];
}

export default function NewApplicationForm({ jobs }: NewApplicationFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [jobId, setJobId] = useState('');
  const [status, setStatus] = useState<ApplicationStatus>('applied');
  const [appliedAt, setAppliedAt] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [duplicateError, setDuplicateError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setDuplicateError(null);
    setSuccessMessage(null);

    if (!jobId) {
      setFormError('Please select a job.');
      return;
    }

    const result = await createApplicationAction({
      jobId,
      status,
      appliedAt: status === 'wishlist' ? null : (appliedAt || null),
      notes: notes.trim() || null,
    });

    if (result.error) {
      if (result.error === 'You already have an application for this job.') {
        setDuplicateError(result.error);
      } else {
        setFormError(result.error);
      }
      return;
    }

    setSuccessMessage('Application created successfully.');
    setTimeout(() => {
      router.push('/applications');
    }, 800);
  }

  return (
    <div className="flex flex-col gap-6 max-w-2xl">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">New Application</h1>
          <p className="mt-0.5 text-sm text-zinc-500">
            Choose a job and record your application.
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => router.push('/applications')}
          disabled={isPending}
        >
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back
        </Button>
      </div>

      {successMessage && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
          {successMessage}
        </div>
      )}

      {duplicateError && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
          {duplicateError}
        </div>
      )}

      {formError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-200">
          <strong>Error:</strong> {formError}
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex flex-col gap-5 rounded-2xl border border-zinc-100 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
        {/* Job selection */}
        <div className="flex flex-col gap-2">
          <label htmlFor="jobId" className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            Job <span className="text-rose-500">*</span>
          </label>
          <select
            id="jobId"
            value={jobId}
            onChange={(e) => { setJobId(e.target.value); setFormError(null); }}
            className="rounded-lg border border-zinc-200 bg-white px-4 py-2.5 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-400/50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
            required
          >
            <option value="">Select a job...</option>
            {jobs.map((job) => (
              <option key={job.id} value={job.id}>
                {job.title} at {job.company}
                {job.location ? ` — ${job.location}` : ''}
                {job.workMode ? ` (${job.workMode.replace('_', ' ')})` : ''}
              </option>
            ))}
          </select>
          {jobs.length === 0 && (
            <p className="text-xs text-zinc-500">No jobs available. Add a job via <Link href="/jobs/new" className="text-indigo-600 underline">Add Job</Link> or discover jobs.</p>
          )}
        </div>

        {/* Status */}
        <div className="flex flex-col gap-2">
          <label htmlFor="status" className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            Status <span className="text-rose-500">*</span>
          </label>
          <select
            id="status"
            value={status}
            onChange={(e) => { setStatus(e.target.value as ApplicationStatus); setFormError(null); }}
            className="rounded-lg border border-zinc-200 bg-white px-4 py-2.5 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-400/50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
            required
          >
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>{STATUS_LABELS[s]}</option>
            ))}
          </select>
        </div>

        {/* Applied date */}
        <div className="flex flex-col gap-2">
          <label htmlFor="appliedAt" className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            Applied date
          </label>
          <Input
            id="appliedAt"
            type="date"
            value={appliedAt}
            onChange={(e) => setAppliedAt(e.target.value)}
            disabled={status === 'wishlist'}
            className={status === 'wishlist' ? 'opacity-50 cursor-not-allowed' : ''}
          />
          {status === 'wishlist' && (
            <p className="text-xs text-zinc-400">Applied date is not required for wishlist items.</p>
          )}
        </div>

        {/* Notes */}
        <div className="flex flex-col gap-2">
          <label htmlFor="notes" className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            Notes
          </label>
          <textarea
            id="notes"
            rows={4}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="rounded-lg border border-zinc-200 bg-white px-4 py-2.5 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-400/50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
            placeholder="Any notes about this application..."
          />
        </div>

        <div className="flex items-center gap-3 pt-2">
          <Button type="submit" disabled={isPending}>
            {isPending ? 'Creating...' : 'Create Application'}
          </Button>
          <Button type="button" variant="outline" onClick={() => router.push('/applications')}>
            Cancel
          </Button>
        </div>
      </form>
    </div>
  );
}
