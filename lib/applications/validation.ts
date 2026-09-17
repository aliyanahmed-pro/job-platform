import { APPLICATION_STATUSES, COMMUNICATION_DIRECTIONS } from '@/lib/types';
import type { ApplicationStatus, CommunicationDirection } from '@/lib/types';

export const STATUS_LABELS: Record<ApplicationStatus, string> = {
  wishlist: 'Wishlist', applied: 'Applied', interview: 'Interview',
  offer: 'Offer', hired: 'Hired', rejected: 'Rejected',
  no_response: 'No Response', withdrawn: 'Withdrawn',
};
export const DIRECTION_LABELS: Record<CommunicationDirection, string> = {
  inbound: 'Incoming', outbound: 'Outgoing',
};
export const NOTES_LIMIT = 10000;
export const SUBJECT_LIMIT = 200;
export const SNIPPET_LIMIT = 500;

export function isApplicationStatus(value: unknown): value is ApplicationStatus {
  return typeof value === 'string' && APPLICATION_STATUSES.some(status => status === value);
}
export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
export function validateNotes(value: unknown): { notes: string | null; error?: string } {
  if (typeof value !== 'string') return { notes: null, error: 'Notes must be text.' };
  const notes = value.trim();
  if (notes.length > NOTES_LIMIT) return { notes: null, error: 'Notes must be 10,000 characters or fewer.' };
  return { notes: notes || null };
}
export function validateCommunication(form: FormData) {
  const direction = form.get('direction');
  if (typeof direction !== 'string' || !COMMUNICATION_DIRECTIONS.some(value => value === direction)) {
    return { error: 'Choose incoming or outgoing.' } as const;
  }
  const subject = form.get('subject') ?? '';
  const snippet = form.get('contentSnippet') ?? '';
  const rawDate = form.get('communicationDate') ?? '';
  if (typeof subject !== 'string' || typeof snippet !== 'string' || typeof rawDate !== 'string') {
    return { error: 'Communication fields must contain text.' } as const;
  }
  if (subject.trim().length > SUBJECT_LIMIT) return { error: 'Subject must be 200 characters or fewer.' } as const;
  if (snippet.trim().length > SNIPPET_LIMIT) return { error: 'Summary must be 500 characters or fewer.' } as const;
  const date = rawDate.trim();
  if (date) {
    const parsed = new Date(date + 'T00:00:00.000Z');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed.getTime())
      || date < '1900-01-01' || date > '2100-12-31' || parsed.toISOString().slice(0, 10) !== date) {
      return { error: 'Enter a valid date between 1900 and 2100.' } as const;
    }
  }
  return { entry: {
    direction: direction as CommunicationDirection,
    subject: subject.trim() || null,
    content_snippet: snippet.trim() || null,
    communication_date: date || null,
  } } as const;
}
export function safeExternalUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch { return null; }
}
