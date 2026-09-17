'use client';

import Link from 'next/link';
import { useRef, useState, useTransition, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { JobCard } from '@/components/ui/job-card';
import { APPLICATION_STATUSES, COMMUNICATION_DIRECTIONS, type Application, type ApplicationCommunication } from '@/lib/types';
import { DIRECTION_LABELS, STATUS_LABELS, NOTES_LIMIT, SUBJECT_LIMIT, SNIPPET_LIMIT, safeExternalUrl } from '@/lib/applications/validation';
import { updateApplicationStatus, updateApplicationNotes, addApplicationCommunication, deleteApplicationCommunication } from '@/lib/actions/applications';

const fieldClass = 'w-full rounded-xl border border-zinc-200 bg-white p-3 text-sm dark:border-zinc-700 dark:bg-zinc-950';

export default function ApplicationDetailClient({ application, communications, communicationsError }: {
  application: Application;
  communications: ApplicationCommunication[];
  communicationsError: string | null;
}) {
  const [pending, startTransition] = useTransition();
  const busy = useRef(false);
  const [feedback, setFeedback] = useState<{ error?: string; success?: string }>({});
  const externalUrl = safeExternalUrl(application.externalApplyUrl);
  const run = (action: () => Promise<{ error?: string; success?: boolean }>, message: string, after?: () => void) => {
    if (busy.current) return;
    busy.current = true;
    setFeedback({});
    startTransition(async () => {
      try {
        const result = await action();
        if (result.error) setFeedback({ error: result.error });
        else if (result.success) {
          setFeedback({ success: message });
          after?.();
        }
      } catch {
        setFeedback({ error: 'Unable to save changes. Please try again.' });
      } finally {
        busy.current = false;
      }
    });
  };
  const saveNotes = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const notes = String(new FormData(event.currentTarget).get('notes') ?? '');
    run(() => updateApplicationNotes(application.id, notes), 'Notes saved.');
  };
  const addCommunication = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    run(() => addApplicationCommunication(application.id, data), 'Communication logged.', () => form.reset());
  };

  return (
    <div className="flex flex-col gap-6">
      <Link href="/applications" className="text-sm text-indigo-600 hover:underline">Back to applications</Link>
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">{application.job?.title ?? 'Standalone application'}</h1>
        <p className="mt-1 text-sm text-zinc-500">{application.job?.company ?? 'No linked job information'}</p>
      </div>
      {feedback.error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{feedback.error}</p>}
      <p role="status" className="text-sm text-zinc-500">{pending ? 'Saving changes...' : feedback.success ?? ''}</p>

      <Card><CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="application-status" className="mb-1 block text-xs font-semibold">Status</label>
            <select id="application-status" value={application.status} disabled={pending} className={fieldClass}
              onChange={event => {
                const status = event.target.value;
                run(() => updateApplicationStatus(application.id, status), 'Status updated.');
              }}>
              {APPLICATION_STATUSES.map(status => <option key={status} value={status}>{STATUS_LABELS[status]}</option>)}
            </select>
          </div>
          <div>
            <p className="text-xs font-semibold">Applied date</p>
            <p className="mt-2 text-sm">{application.appliedAt
              ? <time dateTime={application.appliedAt}>{application.appliedAt}</time> : 'Not recorded'}</p>
          </div>
        </div>
        {application.externalApplyUrl && <div className="break-all text-sm">
          <p className="text-xs font-semibold">External application URL</p>
          {externalUrl ? <a href={externalUrl} target="_blank" rel="noopener noreferrer" className="text-indigo-600 underline">
            {application.externalApplyUrl}
          </a> : <span>{application.externalApplyUrl}</span>}
        </div>}
        <form onSubmit={saveNotes}>
          <fieldset disabled={pending} className="space-y-3">
            <label htmlFor="application-notes" className="block text-xs font-semibold">Notes</label>
            <textarea id="application-notes" name="notes" rows={6} maxLength={NOTES_LIMIT}
              key={application.id + ':' + application.notes} defaultValue={application.notes ?? ''} className={fieldClass} />
            <Button type="submit" size="sm" disabled={pending}>Save notes</Button>
          </fieldset>
        </form>
      </CardContent></Card>

      {application.job ? <JobCard {...application.job} /> :
        <p className="text-sm text-zinc-500">This application has no linked job details. You can keep context in its notes.</p>}

      <Card><CardContent className="space-y-4">
        <h2 className="text-lg font-bold">Communication history</h2>
        {communicationsError ? <p role="alert" className="text-sm text-rose-600">{communicationsError}</p> :
          communications.length === 0 ? <p className="text-sm text-zinc-500">No communications logged yet. Add a conversation or email summary below.</p> :
            <ol className="space-y-4">
              {communications.map(entry => <li key={entry.id} className="rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-zinc-500">{DIRECTION_LABELS[entry.direction]} / {entry.communicationDate
                      ? <time dateTime={entry.communicationDate}>{entry.communicationDate}</time> : 'Date not recorded'}</p>
                    <h3 className="mt-1 font-semibold">{entry.subject ?? 'No subject'}</h3>
                  </div>
                  <Button type="button" variant="ghost" size="sm" disabled={pending}
                    aria-label={'Delete communication: ' + (entry.subject ?? 'No subject')}
                    onClick={() => {
                      if (window.confirm('Delete this communication log entry?')) {
                        run(() => deleteApplicationCommunication(application.id, entry.id), 'Communication deleted.');
                      }
                    }}>Delete</Button>
                </div>
                {entry.contentSnippet && <p className="mt-2 whitespace-pre-wrap break-words text-sm">{entry.contentSnippet}</p>}
              </li>)}
            </ol>}
      </CardContent></Card>

      <Card><CardContent className="space-y-4">
        <h2 className="text-lg font-bold">Log a communication</h2>
        <p className="text-sm text-zinc-500">Record a message you sent or received. This form only saves a log entry; it does not send email.</p>
        <form onSubmit={addCommunication}>
          <fieldset disabled={pending} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="communication-direction" className="mb-1 block text-xs font-semibold">Direction</label>
                <select id="communication-direction" name="direction" defaultValue="inbound" className={fieldClass}>
                  {COMMUNICATION_DIRECTIONS.map(direction => <option key={direction} value={direction}>{DIRECTION_LABELS[direction]}</option>)}
                </select>
              </div>
              <Input id="communication-date" name="communicationDate" label="Date (optional)" type="date" min="1900-01-01" max="2100-12-31" />
            </div>
            <Input id="communication-subject" name="subject" label="Subject (optional)" maxLength={SUBJECT_LIMIT} />
            <div>
              <label htmlFor="communication-summary" className="mb-1 block text-xs font-semibold">Summary (optional, up to 500 characters)</label>
              <textarea id="communication-summary" name="contentSnippet" rows={4} maxLength={SNIPPET_LIMIT} className={fieldClass} />
            </div>
            <Button type="submit" size="sm" disabled={pending}>Log communication</Button>
          </fieldset>
        </form>
      </CardContent></Card>
    </div>
  );
}
