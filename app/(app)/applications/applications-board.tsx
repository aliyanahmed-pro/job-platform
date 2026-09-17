'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { GripVertical } from 'lucide-react';
import { APPLICATION_STATUSES, type Application, type ApplicationStatus } from '@/lib/types';
import { STATUS_LABELS } from '@/lib/applications/validation';

interface ApplicationsBoardProps {
  applications: Application[];
  pendingIds: ReadonlySet<string>;
  onStatusChange: (id: string, status: string) => void;
}

export default function ApplicationsBoard({ applications, pendingIds, onStatusChange }: ApplicationsBoardProps) {
  const dragging = useRef<string | null>(null);
  const [target, setTarget] = useState<ApplicationStatus | null>(null);
  const endDrag = () => { dragging.current = null; setTarget(null); };

  return (
    <div className="min-w-0 space-y-3">
      <p id="board-help" className="text-xs text-zinc-500">Drag a card by its handle, or use its status menu to move it.</p>
      <div role="region" aria-label="Applications board" tabIndex={0}
        className="flex gap-4 overflow-x-auto pb-4 focus-visible:outline-2 focus-visible:outline-indigo-500">
        {APPLICATION_STATUSES.map(status => {
          const cards = applications.filter(application => application.status === status);
          return (
            <section key={status} aria-labelledby={'column-' + status}
              className={'w-72 shrink-0 rounded-2xl border p-3 ' + (target === status
                ? 'border-indigo-400 bg-indigo-50 dark:bg-indigo-950/40'
                : 'border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900/50')}
              onDragOver={event => {
                if (!dragging.current || pendingIds.has(dragging.current)) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                setTarget(status);
              }}
              onDragLeave={event => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setTarget(null);
              }}
              onDrop={event => {
                event.preventDefault();
                const id = dragging.current;
                endDrag();
                // Only accept a drag started by this board; ignore external payloads.
                const application = applications.find(item => item.id === id);
                if (application && !pendingIds.has(application.id) && application.status !== status) {
                  onStatusChange(application.id, status);
                }
              }}>
              <h2 id={'column-' + status} className="mb-3 flex items-center justify-between text-sm font-bold">
                {STATUS_LABELS[status]} <span className="text-xs text-zinc-500">{cards.length}</span>
              </h2>
              <div className="min-h-32 space-y-3">
                {cards.length === 0 && <p className="py-6 text-center text-xs text-zinc-500">No applications</p>}
                {cards.map(application => {
                  const title = application.job?.title ?? 'Standalone application';
                  const moving = pendingIds.has(application.id);
                  return (
                    <article key={application.id} aria-label={title} aria-busy={moving}
                      className="rounded-xl border border-zinc-200 bg-white p-3 shadow-sm dark:border-zinc-700 dark:bg-zinc-950">
                      <div className="flex items-start gap-2">
                        <button type="button" draggable={!moving} disabled={moving}
                          aria-label={'Move ' + title} aria-describedby="board-help"
                          title="Drag to another column, or click to focus the status menu"
                          className="shrink-0 cursor-grab rounded p-1 text-zinc-400 hover:text-indigo-600 disabled:cursor-wait"
                          onClick={event => event.currentTarget.closest('article')?.querySelector('select')?.focus()}
                          onDragStart={event => {
                            if (moving) { event.preventDefault(); return; }
                            dragging.current = application.id;
                            event.dataTransfer.effectAllowed = 'move';
                            event.dataTransfer.setData('application/x-jobseek-application', application.id);
                          }}
                          onDragEnd={endDrag}>
                          <GripVertical className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <div className="min-w-0 flex-1">
                          <Link href={'/applications/' + application.id} draggable={false}
                            className="block break-words text-sm font-bold hover:text-indigo-600 hover:underline">{title}</Link>
                          <p className="mt-1 break-words text-xs text-zinc-500">{application.job?.company ?? 'No company linked'}</p>
                        </div>
                      </div>
                      {application.appliedAt && <p className="mt-3 text-xs text-zinc-500">Applied <time dateTime={application.appliedAt}>{application.appliedAt}</time></p>}
                      <label htmlFor={'board-status-' + application.id} className="mt-3 block text-xs font-semibold">Status</label>
                      <select id={'board-status-' + application.id} value={application.status} disabled={moving}
                        aria-label={'Status for ' + title}
                        className="mt-1 w-full rounded-lg border border-zinc-200 bg-white p-2 text-xs dark:border-zinc-700 dark:bg-zinc-950 disabled:opacity-50"
                        onChange={event => onStatusChange(application.id, event.target.value)}>
                        {APPLICATION_STATUSES.map(value => <option key={value} value={value}>{STATUS_LABELS[value]}</option>)}
                      </select>
                      {moving && <p role="status" className="mt-2 text-xs text-indigo-600">Moving...</p>}
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
