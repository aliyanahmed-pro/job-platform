import 'server-only';
import postgres from 'postgres';
import { readFileSync } from 'node:fs';
import type { EvidenceStore, EvidenceRow, Expected, Ticket } from './types';
import type { ResumeKeywordEvidence } from '@/lib/jobs/keyword-match';

let activeTransactions = 0;
let connection: ReturnType<typeof postgres> | undefined;
function database() {
  if (connection) return connection;
  const url = process.env.RESUME_EVIDENCE_DATABASE_URL;
  const caPath = process.env.RESUME_EVIDENCE_CA_FILE;
  if (process.env.RESUME_EVIDENCE_ENABLED !== 'true' || !url || !caPath) throw new Error('Evidence unavailable');
  const parsed = new URL(url);
  // Pooler usernames append the project ref. Reject all unrelated credential types.
  if (!/^resume_evidence_backend(?:\.[a-z0-9]+)?$/.test(decodeURIComponent(parsed.username))
    || !['postgres:', 'postgresql:'].includes(parsed.protocol) || parsed.search || !parsed.hostname) {
    throw new Error('Evidence unavailable');
  }
  connection = postgres(url, {
    ssl: { ca: readFileSync(caPath, 'utf8'), rejectUnauthorized: true, servername: parsed.hostname },
    prepare: false, max: 3, connect_timeout: 3, idle_timeout: 20, max_lifetime: 300,
    fetch_types: false, onnotice: () => {},
  });
  return connection;
}
/** Internal server boundary: owner must come from verified claims, never request input. */
export function evidenceStore(owner: string): EvidenceStore {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(owner)) {
    throw new Error('Evidence unavailable');
  }
  async function operation(action: string, expected: Expected, payload: object | null = null): Promise<unknown> {
    const sql = database();
    // begin() reserves the transaction connection; no named prepared statements.
    if (activeTransactions >= 3) throw new Error('Evidence busy');
    activeTransactions++;
    try {
    const result = await sql.begin(async tx => {
      await tx`select set_config('request.app_user_id', ${owner}, true),
        set_config('statement_timeout', '3000', true), set_config('lock_timeout', '250', true),
        set_config('idle_in_transaction_session_timeout', '5000', true)`;
      const rows = await tx`select resume_private.evidence_access(
        ${action}::text, ${tx.json({ ...expected })}::jsonb, ${payload === null ? null : tx.json(payload as postgres.JSONValue)}::jsonb) as result`;
      if (rows.length !== 1) throw new Error('Evidence invariant');
      const value: unknown = rows[0].result;
      if (!['claim', 'read'].includes(action) && value !== 0 && value !== 1) throw new Error('Evidence invariant');
      return value;
    });
    // A successful return occurs only after COMMIT acknowledgement.
    return result;
    } finally { activeTransactions--; }
  }
  const ticketPayload = (ticket: Ticket, hash?: string, evidence?: ResumeKeywordEvidence) =>
    ({ source_revision: ticket.source_revision, fencing_token: ticket.fencing_token,
      content_sha256: hash, evidence });
  const affected = (value: unknown) => {
    if (value === 0) return false;
    if (value !== 1) throw new Error('Evidence invariant');
    return true;
  };
  return {
    claim: async expected => await operation('claim', expected) as EvidenceRow | null,
    read: async expected => await operation('read', expected) as EvidenceRow | null,
    bind: async (e, t, h) => affected(await operation('bind', e, ticketPayload(t, h))),
    publish: async (e, t, h, p) => affected(await operation('publish', e, ticketPayload(t, h, p))),
    fail: async (e, t) => { affected(await operation('fail', e, ticketPayload(t))); },
  };
}
