'use client';
import { useState, useMemo, useCallback, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, ChevronDown, ChevronUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { updateApplicationStatus } from '@/lib/actions/applications';
import type { Application, ApplicationStatus } from '@/lib/types';
import type { Job } from '@/lib/types';

export interface ApplicationItem extends Application {
  job?: Job;
}

const STATUS_OPTIONS: ApplicationStatus[] = [
  'wishlist', 'applied', 'interview', 'offer', 'hired', 'rejected', 'no_response', 'withdrawn',
];

const STATUS_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  wishlist: { bg: 'bg-zinc-100', text: 'text-zinc-700', border: 'border-zinc-200' },
  applied: { bg: 'bg-indigo-50', text: 'text-indigo-700', border: 'border-indigo-100' },
  interview: { bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-100' },
  offer: { bg: 'bg-teal-50', text: 'text-teal-700', border: 'border-teal-100' },
  hired: { bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-100' },
  rejected: { bg: 'bg-rose-50', text: 'text-rose-700', border: 'border-rose-100' },
  no_response: { bg: 'bg-violet-50', text: 'text-violet-700', border: 'border-violet-100' },
  withdrawn: { bg: 'bg-orange-50', text: 'text-orange-700', border: 'border-orange-100' },
};

const STATUS_LABELS: Record<ApplicationStatus, string> = {
  wishlist: 'Wishlist', applied: 'Applied', interview: 'Interview',
  offer: 'Offer', hired: 'Hired', rejected: 'Rejected',
  no_response: 'No Response', withdrawn: 'Withdrawn',
};

interface ApplicationsClientProps {
  initialApplications: ApplicationItem[];
  initialError: string | null;
}

export default function ApplicationsClient({ initialApplications, initialError }: ApplicationsClientProps) {
  const router = useRouter();
  const [applications, setApplications] = useState<ApplicationItem[]>(initialApplications);
  const [error] = useState<string | null>(initialError);
  const [filterStatus, setFilterStatus] = useState<ApplicationStatus | 'all'>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [updateIds, setUpdateIds] = useState<Set<string>>(new Set());
  const [updateError, setUpdateError] = useState<string | null>(null);

  const handleStatusChange = useCallback((appId: string, newStatus: string) => {
    if (!appId || isPending || updateIds.has(appId)) return;
    setUpdateError(null);
    setUpdateIds((prev) => new Set([...prev, appId]));
    startTransition(async () => {
      const result = await updateApplicationStatus(appId, newStatus);
      if (result.error) {
        setUpdateError(result.error);
        setUpdateIds((prev) => {
          const n = new Set(prev);
          n.delete(appId);
          return n;
        });
        return;
      }
      // Success: update local state
      setApplications((prev) => prev.map((a) =>
        a.id === appId ? { ...a, status: newStatus as ApplicationStatus, updatedAt: new Date().toISOString() } : a
      ));
      setUpdateIds((prev) => {
        const n = new Set(prev);
        n.delete(appId);
        return n;
      });
    });
  }, [isPending, updateIds]);

  const filtered = useMemo(() => {
    let list = [...applications];
    if (filterStatus !== 'all') {
      list = list.filter((a) => a.status === filterStatus);
    }
    list.sort((a, b) => new Date(b.updatedAt || b.appliedAt || '').getTime() - new Date(a.updatedAt || a.appliedAt || '').getTime());
    return list;
  }, [applications, filterStatus]);

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = { all: applications.length };
    for (const a of applications) {
      counts[a.status] = (counts[a.status] || 0) + 1;
    }
    return counts;
  }, [applications]);

  return (
    <div className="flex flex-col gap-6">
      {/* Page header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Applications</h1>
          <p className="mt-0.5 text-sm text-zinc-500">
            {applications.length} application{applications.length !== 1 ? 's' : ''} in your pipeline
          </p>
        </div>
        <Button onClick={() => router.push('/applications/new')}>
          <Plus className="mr-2 h-4 w-4" />
          New application
        </Button>
      </div>

      {updateError && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-5 py-3 dark:border-rose-800 dark:bg-rose-950/30">
          <p className="text-sm font-medium text-rose-700 dark:text-rose-400">{updateError}</p>
        </div>
      )}

      {error && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3 dark:border-amber-800 dark:bg-amber-950/30">
          <p className="text-sm font-medium text-amber-700 dark:text-amber-400">{error}</p>
        </div>
      )}

      {/* Status filter tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => setFilterStatus('all')}
          className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
            filterStatus === 'all' ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950' : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300'
          }`}
        >
          All ({statusCounts.all || 0})
        </button>
        {STATUS_OPTIONS.map((status) => {
          const colors = STATUS_COLORS[status];
          const count = statusCounts[status] || 0;
          if (count === 0) return null;
          return (
            <button
              key={status}
              onClick={() => setFilterStatus(status)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                filterStatus === status
                  ? `${colors.bg} ${colors.text}`
                  : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300'
              }`}
            >
              {STATUS_LABELS[status]} ({count})
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <div className="flex min-h-[40vh] flex-col items-center justify-center text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-zinc-100 dark:bg-zinc-800">
            <svg className="h-8 w-8 text-zinc-400" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 7.5l-.625 10.632a2.25 2.25 0 01-2.247 2.118H6.622a2.25 2.25 0 01-2.247-2.118L3.75 7.5m6 4.125l2.25 2.25m0 4.125l2.25 2.25m0 4.125l2.25 2.25M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z" />
            </svg>
          </div>
          <h2 className="mt-4 text-xl font-bold">No applications yet</h2>
          <p className="mt-2 max-w-xs text-sm text-zinc-500">
            When you apply to a job, it will show up here so you can track its progress.
          </p>
          <Button className="mt-6" onClick={() => router.push('/discover')}>
            Discover jobs
          </Button>
        </div>
      ) : (
        <div className="grid gap-4">
          {filtered.map((app) => {
            const colors = STATUS_COLORS[app.status];
            const isExpanded = expandedId === app.id;
            return (
              <Card
                key={app.id}
                variant="elevated"
                className="cursor-pointer transition-all hover:-translate-y-0.5"
                onClick={() => setExpandedId(isExpanded ? null : app.id)}
              >
                <CardContent className="p-4 sm:p-5">
                  <div className="flex items-start gap-4">
                    {/* Job info */}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-zinc-900 dark:text-white">
                          {app.job?.title ?? 'Manual Entry'}
                        </h3>
                        {app.job?.workMode && (
                          <Badge variant={app.job.workMode} size="sm">
                            {app.job.workMode.replace('_', ' ')}
                          </Badge>
                        )}
                      </div>
                      <p className="text-sm text-zinc-500 dark:text-zinc-400 font-medium">
                        {app.job?.company ?? 'No company linked'}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-zinc-400 dark:text-zinc-500">
                        {app.appliedAt && (
                          <span>Applied {new Date(app.appliedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                        )}
                        {app.externalApplyUrl && (
                          <span className="text-indigo-600 dark:text-indigo-400">Applied externally</span>
                        )}
                        {app.notes && (
                          <span className="line-clamp-1 text-zinc-500">{app.notes}</span>
                        )}
                      </div>
                    </div>

                    {/* Status badge */}
                    <div className="flex-shrink-0">
                      <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-bold ${colors.bg} ${colors.text} ${colors.border}`}>
                        {STATUS_LABELS[app.status]}
                      </span>
                    </div>

                    {/* Expand toggle */}
                    <div className="flex-shrink-0 text-zinc-400">
                      {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </div>
                  </div>

                  {/* Expanded details */}
                  {isExpanded && (
                    <div className="mt-4 pt-4 border-t border-zinc-100 dark:border-zinc-800 space-y-3">
                      {app.notes && (
                        <div>
                          <p className="text-xs font-semibold text-zinc-500">Notes</p>
                          <p className="text-sm text-zinc-700 dark:text-zinc-300">{app.notes}</p>
                        </div>
                      )}
                      {app.externalApplyUrl && (
                        <div>
                          <p className="text-xs font-semibold text-zinc-500">Apply URL</p>
                          <a href={app.externalApplyUrl} target="_blank" rel="noopener noreferrer" className="text-sm text-indigo-600 underline hover:text-indigo-700 dark:text-indigo-400">
                            {app.externalApplyUrl}
                          </a>
                        </div>
                      )}
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-zinc-500">Status:</span>
                        <select
                          value={app.status}
                          disabled={isPending && updateIds.has(app.id)}
                          className="rounded-lg border border-zinc-200 bg-white px-2 py-1 text-xs text-zinc-700 focus:outline-none focus:ring-2 focus:ring-indigo-400/50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 disabled:opacity-50"
                          onChange={(e) => { e.stopPropagation(); handleStatusChange(app.id, e.target.value); }}
                          onClick={(e) => e.stopPropagation()}
                        >
                          {STATUS_OPTIONS.map((s) => (
                            <option key={s} value={s}>{STATUS_LABELS[s]}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
