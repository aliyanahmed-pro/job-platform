import { deriveResumeKeywordEvidence, validateResumeKeywordEvidence, type ResumeKeywordEvidence } from '@/lib/jobs/keyword-match';
import type { ResumeExtractionResult } from '@/lib/types/resume-extraction';
import { matchingRow, sameBinding, type Binding, type EvidenceRow, type EvidenceStore, type Expected } from './types';

interface Dependencies {
  owner: string;
  expected: Expected;
  store: EvidenceStore;
  current(): Promise<Binding | null>;
  acquire(): Promise<{ bytes: Uint8Array; hash: string } | null>;
  parse(bytes: Uint8Array): Promise<ResumeExtractionResult>;
}
function ready(row: EvidenceRow | null, d: Dependencies): ResumeKeywordEvidence | null {
  return row && matchingRow(row, d.owner, d.expected) && row.state === 'ready'
    && typeof row.content_sha256 === 'string' && /^sha256:[0-9a-f]{64}$/.test(row.content_sha256)
    ? validateResumeKeywordEvidence(row.evidence) : null;
}
/** No I/O is performed inside a DB transaction by this coordinator. */
export async function reuseResumeEvidence(d: Dependencies): Promise<ResumeKeywordEvidence | null> {
  let claim: EvidenceRow | null = null;
  try {
    claim = await d.store.claim(d.expected);
    if (!claim || !matchingRow(claim, d.owner, d.expected)) return null;
    if (claim.state === 'ready') {
      const payload = ready(claim, d);
      const current = await d.current();
      // Re-read under profile lock so a replaced/deleted/reinserted row cannot be used.
      const row = payload && current && sameBinding(current, d.expected) ? await d.store.read(d.expected) : null;
      return row && row.source_revision === claim.source_revision && row.fencing_token === claim.fencing_token
        && row.content_sha256 === claim.content_sha256 ? ready(row, d) : null;
    }
    if (claim.state !== 'extracting') return null;
    const snapshot = await d.acquire();
    if (!snapshot || !await d.store.bind(d.expected, claim, snapshot.hash)) throw new Error('unavailable');
    const parsed = await d.parse(snapshot.bytes);
    if (parsed.status !== 'success' || parsed.contentHash !== snapshot.hash) throw new Error('unavailable');
    const evidence = deriveResumeKeywordEvidence(parsed.text);
    if (!evidence) throw new Error('unavailable');
    const current = await d.current();
    if (!current || !sameBinding(current, d.expected)) throw new Error('unavailable');
    if (!await d.store.publish(d.expected, claim, snapshot.hash, evidence)) return null;
    return evidence;
  } catch {
    if (claim?.state === 'extracting') {
      try { await d.store.fail(d.expected, claim); } catch { /* No raw errors or content are logged. */ }
    }
    return null;
  }
}