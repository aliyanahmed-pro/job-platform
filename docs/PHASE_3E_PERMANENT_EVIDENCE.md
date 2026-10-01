# 3E permanent keyword evidence: local implementation

Status: implementation and live proof completed; final migration applied per the operator. Runtime reuse remains disabled by default in code.
The accepted A1/A3/A4 proofs and the permanent-runtime proof are operator-reported results; final local validation does not repeat live operations.

## Files and activation

- Shared scoring: lib/jobs/keyword-match.ts and personalized-match.ts.
- Extraction: lib/resume/extract.ts and storage.ts.
- Private runtime: lib/resume/evidence/{types,snapshot,core,backend,current}.ts.
- Final migration: supabase/migrations/202609300001_resume_keyword_evidence.sql.
- Dependency: postgres 3.4.7, pinned in package.json/package-lock.json.
- New mocks: tests/resume-evidence.test.mjs; existing extraction/scoring/integration
  mocks updated. The old 3D immutable-file fence still protects historical migrations,
  parser/security internals, upload actions and calibration fixtures; only the four
  explicitly authorized extraction/storage/dependency files are exempted.

No environment files or credentials were changed. Future activation requires
RESUME_EVIDENCE_ENABLED=true, RESUME_EVIDENCE_DATABASE_URL using the restricted
resume_evidence_backend pooler credential, and RESUME_EVIDENCE_CA_FILE pointing
to the downloaded CA. The URL must have no query parameters; TLS settings come
from the explicit verified CA configuration and hostname verification, never an
sslmode override. The backend rejects unrelated database usernames.

With the flag absent, matching remains available with profile-only scoring.
It performs no evidence DB connection or resume Storage read. This is an explicit
rollout default, not a claim that persistent reuse is already active.

## Schema and authority

One private table is preferable for MVP: one row per (user_id, primary_resume),
with no history, queue, vector store, or full-text column. It owns revision,
token, lease and current evidence state together. The profile owns the selected
resume reference; the Storage API owns generation identity.

Columns: user_id FK profiles ON DELETE CASCADE; source_key; random UUID
source_revision; bucket/path/object ID/version ID/nullable ETag; SHA-256 and
byte size; extractor, normalizer, scorer and evidence versions; state,
bigint fencing_token, database-time lease; bounded evidence JSON; fixed sanitized
failure_code and retry_after; timestamps. Primary key supports all owner access;
unique revision index detects an extant UUID collision. Fresh random revisions
are never deliberately recycled, including after deletion/ABA. UUID uniqueness
has the usual negligible probabilistic collision assumption; there is no retained
revision history.

State constraints prevent ready without a hash/payload, and prevent failed or
extracting rows from carrying evidence. Max bytes is 10 MiB. JSON admits only
sorted distinct canonical tokens (runtime validation), plus the existing explicit
resume seniority rank/track. Maximum 10,000 tokens, 100 UTF-16 characters per
token, and 30,000 total token characters. Unsupported oversized payloads fail
closed; they are not truncated into misleading partial evidence. DB validation
also bounds and limits payload shape; runtime checks are stricter for canonical
Unicode tokens, sorting and deduplication.

No text, prose, PDFs, parser diagnostics or profile preferences are persisted.
Token sets still contain sensitive derived personal information (potentially
names and other meaningful words); private access and account deletion matter.

## Transactional synchronization and privileges

The AFTER UPDATE OF resume_storage_path trigger deletes only OLD.id's private row
when OLD/NEW paths are distinct. Unrelated profile updates do not invalidate.
Trigger failure aborts the profile update. Profile deletion cascades through the
FK; the existing auth.users -> profiles cascade also reaches evidence.
The trigger performs no network/Storage operation.

Privileges defined by the final migration:
- resume_evidence_backend: schema USAGE; SELECT/INSERT/UPDATE/DELETE on the new
  table; EXECUTE valid_keyword_evidence(jsonb), evidence_lock_profile(text),
  evidence_access(text,jsonb,jsonb).
- No new public.profiles privileges; no role/password changes, browser table
  grants, Storage grants/policies or configuration changes.
- PUBLIC/anon/authenticated lose any default privileges on the new objects only.
- No runtime EXECUTE on the invalidation trigger function.
- evidence_lock_profile and invalidate_resume_evidence are explicitly postgres-owned
  SECURITY DEFINER functions with search_path=pg_catalog and qualified relations.
  The former returns only a boolean and locks/rechecks the transaction-GUC owner's
  exact selected reference using NOWAIT. The latter deletes only the trigger's OLD.id.
- evidence_access is SECURITY INVOKER. All its evidence DML is subject to
  FORCE RLS and the owner GUC policy. The table/function owner must not be the
  restricted backend role.

Every operation uses a short transaction with parameterized, transaction-local
request.app_user_id, statement_timeout=3s, lock_timeout=250ms and idle transaction
timeout=5s. Profile lock precedes evidence lock; contention becomes unavailable,
not an extraction herd. At most three in-process DB transactions are admitted;
additional requests fall back immediately. Transaction Pooler compatibility:
no session identity dependency, no named prepared statements (prepare:false),
no application SQL outside the bounded transaction, and no download/parser work
inside it. Success is returned only after COMMIT acknowledgement. No SQL or
credential-bearing exceptions are logged.

The credential is trusted: it can SET an arbitrary owner UUID and perform arbitrary
SQL within its grants. RLS protects accidental cross-owner access, not a stolen
backend credential. Direct table grants mean a compromised credential could also
bypass application publication semantics. This is the established trust boundary,
not a claim that RLS prevents credential compromise.

## Lifecycle and validation contract

1. Verified claims identify the owner. Read the selected profile reference and
   validate/canonicalize the owner path (legacy filenames remain supported).
2. Current authenticated Storage info must provide matching bucket/name, nonempty
   object ID/version, valid bounded size and an ETag if supplied. Deleted/archived,
   missing, malformed, ambiguous or unavailable metadata denies reuse.
3. claim locks/rechecks the raw profile reference and evidence row. A matching
   ready row can be returned; a live lease/cooldown returns unavailable.
   New binding/processing versions create a fresh revision and token 1.
   An expired lease or eligible retry increments the token and clears old hash/payload.
4. Ready hit: validate owner/source/state, all binding and processing fields, hash
   shape and payload; re-read current metadata, then read the row again under the
   profile lock. Revision/token/hash must still match. No bytes or parser are used.
   Current profile preferences are separately read for each scoring batch.
5. Claimant: download only the captured versionId using the SDK's supported
   version-addressed stream, bounded to 10 MiB/10 seconds; hash the actual bytes;
   require exact size and matching current metadata after download.
   Metadata waits also have a 10-second result deadline. An info request that
   outlives that deadline is ignored; the SDK info interface has no request-signal
   argument, so its transport may finish later. It cannot publish or mutate state.
6. bind is a fenced conditional UPDATE recording the snapshot hash before parsing.
   Parsing and normalization use the existing child-process limits outside DB
   transactions. The parser's hash must equal the recorded snapshot hash.
7. Re-read current metadata after parsing. Publication is UPDATE only, with
   owner/source/revision/token/extracting/database-clock lease/binding/hash/
   processing predicates, while the selected profile remains locked and verified.
   Exactly one affected row plus committed transaction permits use. Zero discards;
   more than one raises/rolls back. No stale worker can INSERT a deleted row.
8. Failure: fixed extraction_unavailable, no payload or hash, 30-second DB-time
   cooldown. Retry acquires a new token; an expired/superseded worker cannot mark
   the new attempt failed or ready.

The lease is 60 seconds by database clock. It is not extended by application time.
Same-path overwrite or delete/reinsert changes the authoritative binding and
rebinds with a fresh revision. A->B->A profile updates delete the original row
transactionally, so a pre-change worker cannot publish even if the final path is A.
Uncertain commit acknowledgement falls back; a later request may discover the
committed ready row.

Discover, Search and Saved retain their existing withPersonalizedMatch adapter.
Only the shared scoreCurrentUserJobs implementation changes; no page-specific
reuse code, browser endpoint, private DTO or shared public job score is added.

## Races, deletion, and remaining limitations

Storage and PostgreSQL cannot participate in one atomic transaction. This contract
is a validated generation snapshot: the last successful metadata observation
identifies the current generation at that observation, and the parsed bytes are
addressed to that exact generation. A Storage mutation immediately after the last
metadata check may race publication/response. Every subsequent hit revalidates
metadata and denies the stale row. It cannot promise that a displayed score is
current at every instant. Metadata availability/consistency and the A3-supported
exact-generation selector behavior are trust assumptions; no hash is inferred
from ETag. Hits rely on the hash originally computed for that immutable generation,
not a new download on every hit.

Profile selection is serialized at each DB operation; selection can still change
after a read/publication transaction commits. Evidence already used in a rendered
response cannot be withdrawn retroactively. The stored row is synchronously
invalidated on a later profile source change.

A rejected cache hit is not physical deletion. Same-path Storage deletion without
a profile update can leave an inaccessible/stale DB row until rebinding or profile/
account cleanup. Same-path changes are detected by metadata, not a Storage trigger.
Profile replacement/removal deletes the evidence row transactionally after migration;
account/profile deletion cascades evidence. Existing resume Storage cleanup remains
separate and can fail; this change does not fix account deletion or remove historical
Storage versions. Account deletion and confirmed current/observed-version Storage
cleanup remain public-launch prerequisites. Provider backups/internal retention
are not proven erased.

## Completed proof and remaining launch requirements

The operator confirmed live resume replacement invalidation, successful PDF claim,
extraction, SHA-256 binding, ready publication, and personalized scores. A second
Discover request reused the same ready row without changing source_revision,
fencing_token, content_sha256, or updated_at.

The backend uses Postgres.js tx.json(...) for object parameters and SQL NULL for
absent claim/read payloads. Pre-stringifying JSON caused double serialization;
the permanent fix and offline regression across all five actions are retained.

The final migration is retained unchanged. Its equivalent obsolete draft and
temporary diagnostic routes, runtime markers, and one-off proof tooling were removed.
Existing A1/A4 database proof objects remain outside repository cleanup scope.

Account deletion and confirmed current/observed-version Storage cleanup remain
public-launch prerequisites. The documented metadata TOCTOU window still applies.
Runtime activation and credential provisioning remain explicit operator actions;
no credentials belong in this document or repository.