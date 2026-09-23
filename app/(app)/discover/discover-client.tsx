'use client';
import { useState, useEffect, useCallback, useTransition, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { CompanyAvatar } from '@/components/ui/company-avatar';
import { X, Star, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import { JobCard } from '@/components/ui/job-card';
import { Button } from '@/components/ui/button';
import { PersonalizedMatchBadge } from '@/components/ui/personalized-match-badge';
import { saveJobAction } from '@/lib/actions/discover';
import type { PersonalizedJob, JobAction } from '@/lib/types';

interface DiscoverClientProps {
  filtersPending?: boolean;
  initialJobs: PersonalizedJob[];
  initialSavedCount: number | null;
  initialError: string | null;
  initialActionedIds: string[];
}

export default function DiscoverClient({ initialJobs, initialError, initialActionedIds, initialSavedCount, filtersPending = false }: DiscoverClientProps) {
  const router = useRouter();
  const jobs = initialJobs;
  const error = initialError;
  const [currentIndex, setCurrentIndex] = useState(0);
  const [actionedIds, setActionedIds] = useState<Set<string>>(new Set(initialActionedIds));
  const [savedCount, setSavedCount] = useState<number | null>(initialSavedCount);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [showPassAnimation, setShowPassAnimation] = useState(false);
  const [showSaveAnimation, setShowSaveAnimation] = useState(false);
  const [actionPending, startTransition] = useTransition();
  const isPending = actionPending || filtersPending;
  const actionInFlight = useRef(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Available jobs: not yet actioned
  const availableJobs = jobs.filter((j) => !actionedIds.has(j.id));

  // Derive a safe index for the current card
  const safeIndex = availableJobs.length === 0 ? 0 : Math.min(Math.max(currentIndex, 0), availableJobs.length - 1);
  const currentJob = availableJobs[safeIndex];

  const persistAndAdvance = useCallback((id: string, action: JobAction) => {
    if (!id || id !== currentJob?.id || actionedIds.has(id) || actionInFlight.current || isPending) return;
    actionInFlight.current = true;
    setActionError(null);
    startTransition(async () => {
      try {
        const result = await saveJobAction(id, action);
        if (result.error) {
          setActionError(result.error);
          return;
        }
        if (action === 'saved') {
          setSavedCount((prev) => prev === null ? null : prev + 1);
        }
        setShowPassAnimation(action === 'passed');
        setShowSaveAnimation(action === 'saved');
        // Keep the acted card mounted and locked until its animation finishes.
        await new Promise<void>((resolve) => setTimeout(resolve, 600));
        // Removal alone advances the card. The index is only for manual browsing.
        setActionedIds((prev) => new Set([...prev, id]));
        setCurrentIndex(safeIndex);
        if (action === 'saved') {
          setSavedIds((prev) => new Set([...prev, id]));
        }
      } catch {
        setActionError('Failed to save your action. Please try again.');
      } finally {
        setShowPassAnimation(false);
        setShowSaveAnimation(false);
        actionInFlight.current = false;
      }
    });
  }, [isPending, actionedIds, currentJob?.id, safeIndex]);

  const handlePass = useCallback(
    (id: string) => persistAndAdvance(id, 'passed'),
    [persistAndAdvance],
  );
  const handleSave = useCallback(
    (id: string) => persistAndAdvance(id, 'saved'),
    [persistAndAdvance],
  );

  const handlePrev = () => {
    if (actionInFlight.current || isPending) return;
    setCurrentIndex(Math.max(0, safeIndex - 1));
  };

  const handleNext = () => {
    if (actionInFlight.current || isPending) return;
    setCurrentIndex(Math.min(safeIndex + 1, availableJobs.length - 1));
  };

  // Keyboard support
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || (e.target instanceof Element && e.target.closest('input, textarea, select, button, a, summary, [contenteditable]'))) return;
      if (e.key === 'ArrowRight' || e.key === '→') {
        handleSave(currentJob?.id ?? '');
      }
      if (e.key === 'ArrowLeft' || e.key === '←') {
        handlePass(currentJob?.id ?? '');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [currentJob, handlePass, handleSave]);

  if (error) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-red-500/20 to-rose-500/20">
          <Sparkles className="h-8 w-8 text-red-500" />
        </div>
        <h2 className="mt-4 text-xl font-bold">Something went wrong</h2>
        <p className="mt-2 max-w-xs text-sm text-zinc-500">{error}</p>
        <Button variant="outline" className="mt-6" onClick={() => router.refresh()}>
          Try again
        </Button>
      </div>
    );
  }

  if (availableJobs.length === 0) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500/20 to-violet-500/20">
          <Sparkles className="h-8 w-8 text-indigo-500" />
        </div>
        <h2 className="mt-4 text-xl font-bold">You&apos;re all caught up!</h2>
        <p className="mt-2 max-w-xs text-sm text-zinc-500">
          No unreviewed jobs remain for these criteria. Adjust Feed filters above or browse Search.
        </p>
        <Link href="/search" className="mt-4 text-sm text-indigo-600 underline">Browse Search</Link>
        <Button variant="outline" className="mt-6" onClick={() => router.push('/saved')}>
          View saved jobs ({savedCount ?? 'Unavailable'})
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Discover</h1>
          <p className="mt-0.5 text-sm text-zinc-500">
            {availableJobs.length} job{availableJobs.length !== 1 ? 's' : ''} remaining ·{' '}
            <span className="text-amber-600 font-semibold">{savedCount ?? 'Unavailable'} saved</span>
          </p>
        </div>
        <div className="hidden items-center gap-2 sm:flex">
          <Button variant="ghost" size="sm" onClick={handlePrev} disabled={isPending || safeIndex === 0}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="text-xs text-zinc-400">{safeIndex + 1} / {availableJobs.length}</span>
          <Button variant="ghost" size="sm" onClick={handleNext} disabled={isPending || safeIndex >= availableJobs.length - 1}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Progress bar */}
      <div className="h-1 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
        <div
          className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all duration-500"
          style={{ width: `${((safeIndex) / availableJobs.length) * 100}%` }}
        />
      </div>

      {/* Action error banner */}
      {actionError && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-5 py-3 dark:border-rose-800 dark:bg-rose-950/30">
          <p className="text-sm font-medium text-rose-700 dark:text-rose-400">{actionError}</p>
        </div>
      )}

      {/* Card area */}
      <div className="relative mx-auto w-full max-w-lg">
        {currentJob && (
          <div
            className="relative transition-all duration-300"
            style={{
              transform: showPassAnimation
                ? 'translateX(-120%) rotate(-12deg) scale(0.8)'
                : showSaveAnimation
                ? 'translateX(120%) rotate(12deg) scale(0.8)'
                : 'translateX(0) rotate(0deg) scale(1)',
              opacity: showPassAnimation || showSaveAnimation ? 0 : 1,
            }}
          >
            {/* Swipe overlays */}
            {showPassAnimation && (
              <div className="absolute inset-0 z-10 flex items-center justify-center rounded-2xl bg-rose-500/20 pointer-events-none">
                <span className="rotate-[-20deg] rounded-2xl border-4 border-rose-500 px-6 py-2 text-3xl font-black text-rose-500 opacity-80">PASS</span>
              </div>
            )}
            {showSaveAnimation && (
              <div className="absolute inset-0 z-10 flex items-center justify-center rounded-2xl bg-amber-400/20 pointer-events-none">
                <span className="rotate-[20deg] rounded-2xl border-4 border-amber-400 px-6 py-2 text-3xl font-black text-amber-500 opacity-80">SAVE</span>
              </div>
            )}
            <JobCard
              key={currentJob.id}
              id={currentJob.id}
              title={currentJob.title}
              company={currentJob.company}
              companyLogo={currentJob.companyLogo}
              location={currentJob.location}
              salaryMin={currentJob.salaryMin}
              salaryMax={currentJob.salaryMax}
              jobType={currentJob.jobType}
              experienceLevel={currentJob.experienceLevel}
              workMode={currentJob.workMode}
              description={currentJob.description}
              postedAt={currentJob.postedAt}
              personalizedMatchScore={currentJob.personalizedMatchScore}
              saved={savedIds.has(currentJob.id)}
              onPass={handlePass}
              onSave={handleSave}
            />
          </div>
        )}

        {/* Action buttons */}
        <div className="mt-6 flex items-center justify-center gap-4">
          <button
            onClick={() => handlePass(currentJob?.id ?? '')}
            disabled={isPending || !currentJob}
            className="flex h-14 w-14 items-center justify-center rounded-full border-2 border-zinc-200 bg-white text-zinc-400 shadow-lg transition-all hover:scale-110 hover:border-rose-300 hover:text-rose-500 hover:shadow-rose-500/20 active:scale-95 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-500 dark:hover:border-rose-500 dark:hover:text-rose-400 disabled:opacity-50"
            aria-label="Pass"
            title="Pass (←)"
          >
            <X className="h-6 w-6" />
          </button>
          <button
            onClick={() => handleSave(currentJob?.id ?? '')}
            disabled={isPending || !currentJob}
            className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-amber-200 bg-amber-50 text-amber-500 shadow-lg shadow-amber-500/20 transition-all hover:scale-110 hover:border-amber-400 hover:bg-amber-100 hover:shadow-amber-500/30 active:scale-95 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-400 dark:hover:border-amber-400 disabled:opacity-50"
            aria-label="Save"
            title="Save (→)"
          >
            <Star className="h-7 w-7 fill-current" />
          </button>
          <button
            onClick={() => currentJob && router.push(`/applications/new?jobId=${currentJob.id}`)}
            disabled={!currentJob}
            className="flex h-14 w-14 items-center justify-center rounded-full border-2 border-indigo-200 bg-indigo-50 text-indigo-500 shadow-lg shadow-indigo-500/20 transition-all hover:scale-110 hover:border-indigo-400 hover:bg-indigo-100 hover:shadow-indigo-500/30 active:scale-95 dark:border-indigo-700 dark:bg-indigo-950/30 dark:text-indigo-400 dark:hover:border-indigo-400 disabled:opacity-50"
            aria-label="Apply"
            title="Apply now"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 5 5L20 7"/></svg>
          </button>
        </div>

        {/* Keyboard hint */}
        <p className="mt-3 text-center text-[11px] text-zinc-400">
          <kbd className="rounded border border-zinc-200 bg-zinc-100 px-1.5 py-0.5 font-mono dark:border-zinc-700 dark:bg-zinc-800">←</kbd>
          {' '}Pass{' '}
          <kbd className="rounded border border-zinc-200 bg-zinc-100 px-1.5 py-0.5 font-mono dark:border-zinc-700 dark:bg-zinc-800">→</kbd>
          {' '}Save
        </p>
      </div>

      {/* Coming up next preview */}
      {availableJobs[safeIndex + 1] && (
        <div className="mx-auto w-full max-w-lg">
          <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-zinc-400">Coming up next</p>
          <div className="overflow-hidden rounded-xl border border-zinc-100 bg-zinc-50/50 px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900/50">
            <div className="flex items-center gap-3">
              <CompanyAvatar company={availableJobs[safeIndex + 1].company}
                className="h-8 w-8 rounded-lg object-cover bg-zinc-100 dark:bg-zinc-800"
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold truncate">{availableJobs[safeIndex + 1].title}</p>
                <p className="text-xs text-zinc-500">{availableJobs[safeIndex + 1].company}</p>
              </div>
              <PersonalizedMatchBadge score={availableJobs[safeIndex + 1].personalizedMatchScore} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
