'use client';
import { BookmarkX, ArrowDown, ArrowUp } from 'lucide-react';
import { JobCard } from '@/components/ui/job-card';
import { Button } from '@/components/ui/button';
import { unsaveJobAction } from '@/lib/actions/discover';
import { useState, useMemo, useCallback, useTransition } from 'react';
import type { Job } from '@/lib/types';

export interface SavedJobItem extends Job {
  savedAt: string;
}

type SortOption = 'dateSaved' | 'company' | 'title';

interface SavedClientProps {
  initialJobs: SavedJobItem[];
  initialError: string | null;
}

export default function SavedClient({ initialJobs, initialError }: SavedClientProps) {
  const [jobs, setJobs] = useState<SavedJobItem[]>(initialJobs);
  const [error] = useState<string | null>(initialError);
  const [unsavedIds, setUnsavedIds] = useState<Set<string>>(new Set());
  const [sortBy, setSortBy] = useState<SortOption>('dateSaved');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [isPending, startTransition] = useTransition();
  const [actionError, setActionError] = useState<string | null>(null);

  const toggleSort = useCallback((option: SortOption) => {
    if (sortBy === option) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(option);
      setSortDir('desc');
    }
  }, [sortBy]);

  const handleUnsave = useCallback((jobId: string) => {
    if (!jobId || isPending || unsavedIds.has(jobId)) return;
    setActionError(null);
    setUnsavedIds((prev) => new Set([...prev, jobId]));
    startTransition(async () => {
      const result = await unsaveJobAction(jobId).catch(() => ({ error: 'Unable to confirm removal. Please try again.' }));
      if (result.error) {
        setActionError(result.error);
        setUnsavedIds((prev) => {
          const n = new Set(prev);
          n.delete(jobId);
          return n;
        });
        return;
      }
      // Success: remove from local list so card disappears
      setJobs((prev) => prev.filter((j) => j.id !== jobId));
    });
  }, [isPending, unsavedIds]);

  const visibleJobs = useMemo(() => {
    return jobs.filter((j) => !unsavedIds.has(j.id));
  }, [jobs, unsavedIds]);

  const savedJobs = useMemo(() => {
    const list = [...visibleJobs];
    list.sort((a, b) => {
      const aVal = sortBy === 'dateSaved' ? a.savedAt : sortBy === 'company' ? a.company : a.title;
      const bVal = sortBy === 'dateSaved' ? b.savedAt : sortBy === 'company' ? b.company : b.title;
      const cmp = aVal.localeCompare(bVal);
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [visibleJobs, sortBy, sortDir]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Saved Jobs</h1>
          <p className="mt-0.5 text-sm text-zinc-500">
            {savedJobs.length} job{savedJobs.length !== 1 ? 's' : ''} saved and ready to apply
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-zinc-400">Sort:</span>
          <button
            onClick={() => toggleSort('dateSaved')}
            className={`inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
              sortBy === 'dateSaved' ? 'bg-indigo-600 text-white' : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300'
            }`}
          >
            Date {sortBy === 'dateSaved' && (sortDir === 'asc' ? <ArrowDown className="h-3 w-3" /> : <ArrowUp className="h-3 w-3" />)}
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

      {savedJobs.length === 0 ? (
        <div className="flex min-h-[50vh] flex-col items-center justify-center text-center">
          <div className="flex h-20 w-20 items-center justify-center rounded-full bg-zinc-100 dark:bg-zinc-800">
            <BookmarkX className="h-10 w-10 text-zinc-300 dark:text-zinc-600" />
          </div>
          <h2 className="mt-4 text-xl font-bold">No saved jobs yet</h2>
          <p className="mt-2 max-w-xs text-sm text-zinc-500">
            When you find a role that excites you, save it here. It&apos;ll appear in this list for easy access.
          </p>
          <Button className="mt-6" onClick={() => (window.location.href = '/discover')}>
            Start discovering
          </Button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {savedJobs.map((job) => (
            <div key={job.id} className="group relative">
              <JobCard
                {...job}
                saved
                className="transition-opacity duration-300"
              />
              <button
                onClick={() => handleUnsave(job.id)}
                disabled={isPending || unsavedIds.has(job.id)}
                className="absolute top-3 right-3 rounded-full bg-white/90 px-2 py-1 text-[10px] font-semibold text-rose-500 shadow-sm backdrop-blur hover:bg-rose-50 dark:bg-zinc-900/90 dark:text-rose-400 dark:hover:bg-rose-950/40 transition-colors disabled:opacity-50"
                title="Unsave"
              >
                Unsave
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
