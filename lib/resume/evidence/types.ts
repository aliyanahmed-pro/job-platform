import type { ResumeKeywordEvidence } from '@/lib/jobs/keyword-match';
import { KEYWORD_MATCH_VERSION } from '@/lib/jobs/keyword-match';
import { EXTRACTOR_VERSION } from '../limits';

export const PROCESSING = Object.freeze({
  extractor_version: EXTRACTOR_VERSION,
  normalizer_version: 'resume-nfc-keyword-nfkc-v1',
  scorer_version: KEYWORD_MATCH_VERSION,
  evidence_version: 'resume-token-set-v1',
});
export interface Binding {
  bucket: 'resumes';
  storage_path: string;
  storage_object_id: string;
  storage_version_id: string;
  storage_etag: string | null;
  content_size: number;
}
export interface Expected extends Binding {
  profile_path: string;
  extractor_version: string;
  normalizer_version: string;
  scorer_version: string;
  evidence_version: string;
}
export interface Ticket { source_revision: string; fencing_token: string }
export interface EvidenceRow extends Expected, Ticket {
  user_id: string;
  source_key: 'primary_resume';
  state: 'extracting' | 'ready' | 'failed';
  content_sha256: string | null;
  evidence: unknown;
}
export interface EvidenceStore {
  claim(expected: Expected): Promise<EvidenceRow | null>;
  bind(expected: Expected, ticket: Ticket, hash: string): Promise<boolean>;
  publish(expected: Expected, ticket: Ticket, hash: string, evidence: ResumeKeywordEvidence): Promise<boolean>;
  fail(expected: Expected, ticket: Ticket): Promise<void>;
  read(expected: Expected): Promise<EvidenceRow | null>;
}
export function sameBinding(a: Binding, b: Binding): boolean {
  return a.bucket === b.bucket && a.storage_path === b.storage_path
    && a.storage_object_id === b.storage_object_id && a.storage_version_id === b.storage_version_id
    && a.storage_etag === b.storage_etag && a.content_size === b.content_size;
}
export function matchingRow(row: EvidenceRow, owner: string, expected: Expected): boolean {
  return row.user_id === owner && row.source_key === 'primary_resume' && sameBinding(row, expected)
    && Object.entries(PROCESSING).every(([key, value]) => row[key as keyof typeof PROCESSING] === value);
}
