'use client';
import { useState, useCallback, useTransition, useMemo } from 'react';
import { CompanyAvatar } from '@/components/ui/company-avatar';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { undoPassAction } from '@/lib/actions/discover';
import type { Job } from '@/lib/types';

type SortOption = 'datePassed' | 'company' | 'title';

interface SkippedJobItem extends Job {
  passedAt: string;
}

interface SkippedClientProps {
  initialJobs: SkippedJobItem[];
  initialError: string | null;
}

export default function SkippedClient({ initialJobs, initialError }: SkippedClientProps) {
  const [jobs, setJobs] = useState<SkippedJobItem[]>(initialJobs);
  const [error] = useState<string | null>(initialError);
  const [sortBy, setSortBy] = useState<SortOption>('datePassed');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [isPending, startTransition] = useTransition();
  const [undoIds, setUndoIds] = useState<Set<string>>(new Set());
  const [actionError, setActionError] = useState<string | null>(null);

  const toggleSort = useCallback((option: SortOption) => {
    if (sortBy === option) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(option);
      setSortDir('desc');
    }
  }, [sortBy]);

  const handleUndo = useCallback((jobId: string) => {
    if (!jobId || isPending || undoIds.has(jobId)) return;
    setActionError(null);
    setUndoIds((prev) => new Set([...prev, jobId]));
    startTransition(async () => {
      const result = await undoPassAction(jobId).catch(() => ({ error: 'Unable to confirm restore. Please try again.' }));
      if (result.error) {
        setActionError(result.error);
        setUndoIds((prev) => {
          const n = new Set(prev);
          n.delete(jobId);
          return n;
        });
        return;
      }
      // Success: remove from local list
      setJobs((prev) => prev.filter((j) => j.id !== jobId));
    });
  }, [isPending, undoIds]);

  const visibleJobs = useMemo(() => {
    return jobs.filter((j) => !undoIds.has(j.id));
  }, [jobs, undoIds]);

  const skippedJobs = useMemo(() => {
    const list = [...visibleJobs];
    list.sort((a, b) => {
      const aVal = sortBy === 'datePassed' ? a.passedAt : sortBy === 'company' ? a.company : a.title;
      const bVal = sortBy === 'datePassed' ? b.passedAt : sortBy === 'company' ? b.company : b.title;
      const cmp = aVal.localeCompare(bVal);
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [visibleJobs, sortBy, sortDir]);

  return (
    <div className="flex flex-col gap-6">
      {/* Page header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Skipped Jobs</h1>
          <p className="mt-0.5 text-sm text-zinc-500">
            {skippedJobs.length} job{skippedJobs.length !== 1 ? 's' : ''} you passed on
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-zinc-400">Sort:</span>
          <button
            onClick={() => toggleSort('datePassed')}
            className={`inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
              sortBy === 'datePassed' ? 'bg-indigo-600 text-white' : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300'
            }`}
          >
            Date {sortBy === 'datePassed' && (sortDir === 'asc' ? <ArrowDown className="h-3 w-3" /> : <ArrowUp className="h-3 w-3" />)}
          </button>
          <button
            onClick={() => toggleSort('company')}
            className={`inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
              sortBy === 'company' ? 'bg-indigo-600 text-white' : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300'
            }`}
          >
            Company {sortBy === 'company' && (sortDir === 'asc' ? <ArrowDown className="h-3 w-3" /> : <ArrowUp className="h-3 w-3" />)}
          </button>
          <button
            onClick={() => toggleSort('title')}
            className={`inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
              sortBy === 'title' ? 'bg-indigo-600 text-white' : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300'
            }`}
          >
            Title {sortBy === 'title' && (sortDir === 'asc' ? <ArrowDown className="h-3 w-3" /> : <ArrowUp className="h-3 w-3" />)}
          </button>
        </div>
      </div>

      {actionError && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-5 py-3 dark:border-rose-800 dark:bg-rose-950/30">
          <p className="text-sm font-medium text-rose-700 dark:text-rose-400">{actionError}</p>
        </div>
      )}

      {error && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3 dark:border-amber-800 dark:bg-amber-950/30">
          <p className="text-sm font-medium text-amber-700 dark:text-amber-400">{error}</p>
        </div>
      )}

      {skippedJobs.length === 0 ? (
        <div className="flex min-h-[50vh] flex-col items-center justify-center text-center">
          <div className="flex h-20 w-20 items-center justify-center rounded-full bg-zinc-100 dark:bg-zinc-800">
            <svg className="h-10 w-10 text-zinc-300 dark:text-zinc-600" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9.75 9.75l4.5 4.5m0-4.5l-4.5 4.5M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <h2 className="mt-4 text-xl font-bold">No skipped jobs</h2>
          <p className="mt-2 max-w-xs text-sm text-zinc-500">
            When you pass on a job, it shows up here. You can always revisit it later.
          </p>
          <Button className="mt-6" onClick={() => (window.location.href = '/discover')}>
            Start discovering
          </Button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {skippedJobs.map((job) => (
            <div key={job.id} className="group relative">
              <div className="relative overflow-hidden rounded-2xl border border-zinc-100 bg-white dark:border-zinc-800 dark:bg-zinc-950 transition-opacity duration-300">
                <div className="p-5 sm:p-6">
                  {/* Header */}
                  <div className="flex items-start gap-4">
                    <CompanyAvatar company={job.company}
                      className="h-12 w-12 rounded-xl object-cover shadow-sm ring-1 ring-zinc-100 dark:ring-zinc-800 flex-shrink-0 bg-zinc-50"
                    />
                    <div className="min-w-0 flex-1">
                      <h3 className="text-base font-bold text-zinc-900 dark:text-white leading-snug tracking-tight">{job.title}</h3>
                      <p className="text-sm text-zinc-500 dark:text-zinc-400 font-medium">{job.company}</p>
                    </div>
                    <span className="flex-shrink-0 rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-600 dark:bg-rose-950/40 dark:text-rose-400">
                      Passed
                    </span>
                  </div>

                  {/* Badges */}
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Badge variant={job.workMode ?? 'outline'} size="sm">{job.workMode?.replace('_', ' ') ?? 'Work mode unknown'}</Badge>
                    <Badge variant={job.jobType ?? 'outline'} size="sm">{job.jobType?.replace('_', ' ') ?? 'Job type unknown'}</Badge>
                    <Badge variant="outline" size="sm">{job.experienceLevel ?? 'Experience unknown'}</Badge>
                  </div>

                  {/* Details */}
                  <div className="mt-3 flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400 font-medium">
                    <span>{job.location}</span>
                    <span>Passed {new Date(job.passedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                  </div>
                </div>
              </div>
              <button
                onClick={() => handleUndo(job.id)}
                disabled={isPending || undoIds.has(job.id)}
                className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white py-2 text-xs font-semibold text-zinc-600 transition-colors hover:border-teal-300 hover:bg-teal-50 hover:text-teal-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:border-teal-700 dark:hover:bg-teal-950/40 dark:hover:text-teal-300 disabled:opacity-50"
              >
                <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182" />
                </svg>
                {undoIds.has(job.id) ? 'Restoring...' : 'Restore'}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
