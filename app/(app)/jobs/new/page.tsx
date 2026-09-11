'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { createJobAction } from '@/lib/actions/jobs';
import type { JobType, WorkMode, ExperienceLevel } from '@/lib/types';

const JOB_TYPE_OPTIONS: { value: JobType; label: string }[] = [
  { value: 'full_time', label: 'Full-time' },
  { value: 'part_time', label: 'Part-time' },
  { value: 'contract', label: 'Contract' },
  { value: 'internship', label: 'Internship' },
];
const WORK_MODE_OPTIONS: { value: WorkMode; label: string }[] = [
  { value: 'remote', label: 'Remote' },
  { value: 'hybrid', label: 'Hybrid' },
  { value: 'onsite', label: 'On-site' },
];
const EXPERIENCE_OPTIONS: { value: ExperienceLevel; label: string }[] = [
  { value: 'entry', label: 'Entry' },
  { value: 'mid', label: 'Mid' },
  { value: 'senior', label: 'Senior' },
  { value: 'lead', label: 'Lead' },
];

export default function NewJobPage() {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [company, setCompany] = useState('');
  const [location, setLocation] = useState('');
  const [jobType, setJobType] = useState<JobType>('full_time');
  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevel>('mid');
  const [workMode, setWorkMode] = useState<WorkMode>('remote');
  const [salaryMin, setSalaryMin] = useState('');
  const [salaryMax, setSalaryMax] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSuccessMessage(null);
    setSubmitting(true);

    const result = await createJobAction({
      title,
      company,
      location: location || undefined,
      jobType,
      experienceLevel,
      workMode,
      salaryMin: salaryMin || undefined,
      salaryMax: salaryMax || undefined,
      sourceUrl: sourceUrl || undefined,
      description: description || undefined,
    });

    setSubmitting(false);

    if (result.error) {
      setFormError(result.error);
      return;
    }

    setSuccessMessage('Job added successfully.');
    // Redirect to search so the user sees their new private job
    setTimeout(() => {
      router.push('/search');
    }, 800);
  }

  return (
    <div className="flex flex-col gap-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">Add Job</h1>
        <p className="mt-0.5 text-sm text-zinc-500">Manually add a job you found elsewhere. It will be private to you.</p>
      </div>

      {successMessage && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
          {successMessage}
        </div>
      )}

      {formError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-200">
          <strong>Error:</strong> {formError}
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex flex-col gap-5 rounded-2xl border border-zinc-100 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <label htmlFor="title" className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">Job title <span className="text-rose-500">*</span></label>
            <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Senior Frontend Engineer" required />
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="company" className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">Company <span className="text-rose-500">*</span></label>
            <Input id="company" value={company} onChange={(e) => setCompany(e.target.value)} placeholder="e.g. Stripe" required />
          </div>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <label htmlFor="location" className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">Location</label>
            <Input id="location" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="City, country, or Remote" />
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="sourceUrl" className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">Source URL</label>
            <Input id="sourceUrl" type="url" value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="https://..." />
          </div>
        </div>

        <div className="grid gap-5 sm:grid-cols-3">
          <div className="flex flex-col gap-2">
            <label htmlFor="jobType" className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">Job type</label>
            <select id="jobType" value={jobType} onChange={(e) => setJobType(e.target.value as JobType)} className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm shadow-sm dark:border-zinc-700 dark:bg-zinc-900">
              {JOB_TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="experienceLevel" className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">Experience</label>
            <select id="experienceLevel" value={experienceLevel} onChange={(e) => setExperienceLevel(e.target.value as ExperienceLevel)} className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm shadow-sm dark:border-zinc-700 dark:bg-zinc-900">
              {EXPERIENCE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="workMode" className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">Work mode</label>
            <select id="workMode" value={workMode} onChange={(e) => setWorkMode(e.target.value as WorkMode)} className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm shadow-sm dark:border-zinc-700 dark:bg-zinc-900">
              {WORK_MODE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <label htmlFor="salaryMin" className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">Salary min</label>
            <Input id="salaryMin" type="number" min={0} value={salaryMin} onChange={(e) => setSalaryMin(e.target.value)} placeholder="e.g. 120000" />
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="salaryMax" className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">Salary max</label>
            <Input id="salaryMax" type="number" min={0} value={salaryMax} onChange={(e) => setSalaryMax(e.target.value)} placeholder="e.g. 180000" />
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="description" className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">Description</label>
          <textarea id="description" rows={4} value={description} onChange={(e) => setDescription(e.target.value)} className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:border-zinc-700 dark:bg-zinc-900" placeholder="What the role involves..." />
        </div>

        <div className="flex items-center gap-3 pt-2">
          <Button type="submit" disabled={submitting}>
            {submitting ? 'Saving…' : 'Add job'}
          </Button>
          <Button type="button" variant="outline" onClick={() => router.push('/search')}>
            Cancel
          </Button>
        </div>
      </form>
    </div>
  );
}
