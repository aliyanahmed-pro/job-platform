'use client';
import { BookmarkX, ArrowDown, ArrowUp } from 'lucide-react';
import { JobCard } from '@/components/ui/job-card';
import { Button } from '@/components/ui/button';
import { unsaveJobAction } from '@/lib/actions/discover';
import { useState, useMemo, useCallback, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { savedHref, type SavedState } from '@/lib/jobs/saved-params';
import type { SavedJobItem } from '@/lib/types';

interface SavedClientProps {
  initialJobs: SavedJobItem[];
  initialError: string | null;
  state: SavedState;
  count: number;
  totalPages: number;
}

export default function SavedClient({ initialJobs, initialError, state, count, totalPages }: SavedClientProps) {
  const router = useRouter();
  const { sort: sortBy, direction: sortDir } = state;
  const jobs = initialJobs;
  const error = initialError;
  const [unsavedIds, setUnsavedIds] = useState<Set<string>>(new Set());
  const [isPending, startTransition] = useTransition();
  const [actionError, setActionError] = useState<string | null>(null);

  const toggleSort = useCallback((option: SavedState['sort']) => {
    startTransition(() => router.push(savedHref({
      page: 1, sort: option, direction: sortBy === option && sortDir === 'desc' ? 'asc' : 'desc',
    }), { scroll: false }));
  }, [router, sortBy, sortDir]);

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
      // Already hidden optimistically; refresh count, page membership and scores.
      router.refresh();
    });
  }, [isPending, unsavedIds, router]);

  const savedJobs = useMemo(() => jobs.filter(job => !unsavedIds.has(job.id)), [jobs, unsavedIds]);
  const visibleCount = Math.max(0, count - unsavedIds.size);

  return (
    <div className="flex flex-col gap-6" aria-busy={isPending}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Saved Jobs</h1>
          <p className="mt-0.5 text-sm text-zinc-500">
            {visibleCount} job{visibleCount !== 1 ? 's' : ''} saved and ready to apply
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-zinc-400">Sort:</span>
          <button
            disabled={isPending}
            onClick={() => toggleSort('dateSaved')}
            className={`inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
              sortBy === 'dateSaved' ? 'bg-indigo-600 text-white' : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300'
            }`}
          >
            Date {sortBy === 'dateSaved' && (sortDir === 'asc' ? <ArrowDown className="h-3 w-3" /> : <ArrowUp className="h-3 w-3" />)}
          </button>
          <button
            disabled={isPending}
            onClick={() => toggleSort('company')}
            className={`inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
              sortBy === 'company' ? 'bg-indigo-600 text-white' : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300'
            }`}
          >
            Company {sortBy === 'company' && (sortDir === 'asc' ? <ArrowDown className="h-3 w-3" /> : <ArrowUp className="h-3 w-3" />)}
          </button>
          <button
            disabled={isPending}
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
          <h2 className="mt-4 text-xl font-bold">{visibleCount ? 'Updating saved jobs...' : 'No saved jobs yet'}</h2>
          <p className="mt-2 max-w-xs text-sm text-zinc-500">
            When you find a role that excites you, save it here. It&apos;ll appear in this list for easy access.
          </p>
          <Button className="mt-6" onClick={() => router.push('/discover')}>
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
      {!error && (
        <nav aria-label="Saved pagination" className="flex items-center justify-between gap-3">
          <Button variant="outline" size="sm" disabled={isPending || state.page <= 1}
            onClick={() => startTransition(() => router.push(savedHref({ ...state, page: state.page - 1 }), { scroll: false }))}>Previous</Button>
          <span className="text-sm text-zinc-500">Page {state.page} of {totalPages} / {visibleCount} results</span>
          <Button variant="outline" size="sm" disabled={isPending || state.page >= totalPages}
            onClick={() => startTransition(() => router.push(savedHref({ ...state, page: state.page + 1 }), { scroll: false }))}>Next</Button>
        </nav>
      )}
    </div>
  );
}
