# Phase 3D: deterministic calibration and extraction reuse design

Starting commit: `1a45e75bdecea4ae76311cc56384e85278d4abdd`, branch `phase-3-ai`.
**Decision: accept keyword-overlap-v2 and the “Keyword match” label. Extraction reuse is design only.**
No migrations, persistence, embeddings, providers, deployment or commit are part of 3D.

## Resumed work and evaluation provenance

The interrupted tree already held the v2 candidate in `lib/jobs/keyword-match.ts`, a byte-preserved v1 snapshot, the scorer-injectable evaluator, the comparison runner and 30 holdouts. Those files parsed and ran; the interruption was a shell quoting problem in a condensed report command, not corrupt implementation. The original 36 fixtures, their expected bands, and `observed.json` remain unchanged. The continuation finished the private helper's profile-level wiring, label, regression/security tests, separate artifacts and this design.

The rules were fixed before the 30 synthetic holdouts were authored and evaluated. Both sets are hand-authored engineering diagnostics, not independent scientific ground truth or estimates of production accuracy. No band thresholds or expected labels were adjusted after seeing results. Bands stay NONE=0, LOW=1–34, MEDIUM=35–69, HIGH=70–100. Severe false high means observed HIGH versus expected LOW/NONE; severe false low is the inverse. Any-band over/underestimates are reported separately. Neither bands nor scores describe hiring probability or qualification certainty.

| Set | Fixtures | Agreement count | Agreement | Overestimates | Underestimates | Severe false highs | Severe false lows |
|---|---:|---:|---:|---:|---:|---:|---:|
| 3C diagnostic | 36 | 17 → 25 | 47.2% → 69.4% | 5 → 2 | 14 → 9 | 1 → 0 | 8 → 3 |
| New holdouts | 30 | 12 → 22 | 40.0% → 73.3% | 8 → 3 | 10 → 5 | 1 → 0 | 8 → 2 |

**No new overestimates, severe false highs or severe false lows in either set.** This is bounded evidence, not a guarantee about all text.
The sole worsening band is holdout `specific-plus-generic`: **83/HIGH → 65/MEDIUM** for a Rust developer with teamwork evidence. Generic preferences still occupy the original profile denominator, so their discount also lowers a genuine mixed match. This conservative adjacent-band regression is accepted and explicitly retained; no fixture or constant was adjusted to conceal it. The aggregate benefit is eight additional diagnostic agreements and ten additional holdout agreements and removal of both known severe false highs. CRM exact scores also fall slightly within HIGH because the generic resume-token set contains “management”; this remains a documented lexical limitation.

## Exact accepted rules

1. **App-owned aliases:** AI ↔ artificial intelligence, ML ↔ machine learning, CRM ↔ customer relationship management, JS ↔ JavaScript, TS ↔ TypeScript. The exact phrase software developer canonicalizes to software engineer. These apply equally to profile phrases, resume tokens and job text and deduplicate equivalent preferences. No user-controlled map, general stemming or external NLP.
2. **Boundaries and context:** Java/JavaScript, C/C++, SQL/NoSQL remain different tokens. React/React Native remain different phrases; React token overlap inside React Native still earns excessive credit in the retained limitation below. Numeric ML quantities and TS followed by clearance/SCI do not expand. These narrow guards do not solve every acronym ambiguity.
3. **Core formula retained:** round/clamp `(70 × P + 30 × R) × seniorityFactor` to integer 0–100. Non-generic profile title/description credit stays 1/0.5. Resume title/description weights stay 2/1. Missing channels are not reweighted.
4. **Generic preferences:** exact phrases communication, teamwork, leadership, problem solving and project management receive a profile multiplier of 0.5 in titles and 0.25 in descriptions. Thus description-only generic profile credit is 0.5 × 0.25. The profile denominator is unchanged.
5. **Generic resume terms:** component tokens of those phrases receive 25% of normal matched-token credit; the job-token denominator remains unchanged. No profession is declared inherently relevant or irrelevant. This is a small explicit vocabulary, not broad semantic classification.
6. **Explicit seniority:** private evidence gains optional `experienceLevel`; job input accepts the already-loaded job level. The authenticated helper selects only `job_preferences_keywords, experience_level` from its owner's profile. Structured entry/mid/senior/lead correspond to ranks 1/2/3/4 and take precedence.
7. **Text fallback:** intern=0, junior=1, mid=2, senior=3, staff/principal/lead=4, manager=3 and director=4. A job title looks for a level among its first four tokens. Resume fallback requires a leading role statement (optionally “Role:”, “Title:”, “I am”, etc.) and a recognized role noun among its first eight tokens. Ordinary mentions such as mentoring junior engineers do not set candidate level. Conflicting resume levels are ignored. Job preferences are not treated as declarations of candidate seniority. Associate alone is ambiguous and not ranked.
8. **Adjustment:** if both explicit levels are usable, multiply by `1 / (1 + max(0, jobRank − candidateRank))`. Equal/higher candidate level gets no penalty, and a gap never automatically forces zero. Non-entry individual-contributor and management tracks are not assumed interchangeable; unsupported/ambiguous levels give no penalty. Text heuristics remain limited and can misread unfamiliar title conventions. No age, dates or unrelated personal attributes are used.
9. **Bounds and repetition:** existing title/description/resume/keyword limits and the first-100-keyword cap remain. Canonical expansion must also fit the field limit; oversized fields are ignored whole. Distinct phrases/tokens still prevent repetition from adding credit. No noise-driven positive boosts or bound relaxation were introduced.
10. **Batch/privacy:** evidence is prepared once per batch. Helper authentication, extractor ownership checks, one extraction per batch, failure fallback, derived-only DTOs, loader order/pagination, and `jobs.match_score` protection remain. There is no per-card call, user-global cache or score persistence.

### Findings by failure mode

- Both diagnostic software-role synonyms: **15 → 100**; contextual holdout: **30 → 100**.
- ML/AI expansions: **0 → 100**; CRM **0 → 93**. JS/TS/ML/CRM contextual holdouts improve to HIGH. The unlisted NLP holdout still misses: no open-ended alias expansion was added.
- Junior/principal: **78 → 19**; junior/senior holdout: **90 → 30**. Explicit mid/senior: **100 → 50**. Matching staff remains HIGH; manager/director: **90 → 45**.
- Generic/accounting: **50 → 13**; generic/auditor: **53 → 13**. Generic title transfer remains MEDIUM (**82 → 38**, holdout **85 → 39**).
- All strict substring controls remain zero, including reverse-direction holdouts. Frontend/accounting, ML quantity and TS-clearance controls remain NONE.
- React/React Native, sparse role context, unknown seniority and IC-to-management relevance remain overestimated. Fixed-channel underestimates, description discount, unlisted acronyms, single-letter C exclusion and long-description dilution remain. Negation is not understood; the resume cap merely limits its impact.
- This supports the more precise **“Keyword match”** label on JobCard and Discover preview. Scores remain advisory lexical overlap with limited adjustments; no ranking, automatic filtering or qualification claim is added.

### Available-evidence alternatives, evaluated but rejected

| Variant | Diagnostic agreement | Holdout agreement | Severe false highs diagnostic/holdout | Decision |
|---|---:|---:|---:|---|
| fixed-70-30 | 25/36 | 22/30 | 0/0 | Keep |
| reweight-available-to-100 | 26/36 | 22/30 | 1/1 | Reject: negated evidence becomes HIGH |
| bounded-profile-85-resume-50 | 24/36 | 21/30 | 0/0 | Reject: lower agreement and new overestimates |

The alternatives rescale scores for these valid single-channel synthetic inputs; they are offline experiments, not configurable production weights. No counterfactual claim is made about all malformed/mixed inputs.

## Reproduction and artifacts

```powershell
node --import ./tests/fixtures/resume/no-network-preload.mjs evaluation/keyword-match/calibrate.mjs --compact
node --import ./tests/fixtures/resume/no-network-preload.mjs --test --test-concurrency=1 tests/keyword-match-calibration.test.mjs tests/keyword-match-evaluation.test.mjs tests/keyword-match.test.mjs tests/personalized-match-integration.test.mjs
node --import ./tests/fixtures/resume/no-network-preload.mjs evaluation/keyword-match/run.mjs --no-parser
```

- [v1 source snapshot](../evaluation/keyword-match/baseline-v1.ts) reproduces [unchanged 3C results](../evaluation/keyword-match/observed.json).
- [3D comparison](../evaluation/keyword-match/observed-3d.json) contains baseline/candidate metrics, per-fixture deltas and alternatives.
- [30 frozen holdouts](../evaluation/keyword-match/holdouts-3d.mjs) contain all synthetic inputs and rationales.
- [v2 local timings](../evaluation/keyword-match/timing-3d.json) record the no-parser benchmark.
- [Design-only fence](../evaluation/keyword-match/design-only-fence.json) hashes the existing migrations, extraction/security implementation, resume actions/types, dependencies/config and baseline evidence with normalized line endings. This intentionally scoped 3D test must be reviewed when 3E explicitly authorizes persistence; it is not a permanent prohibition on future approved migrations.

## Extraction reuse: design only

### Current lifecycle and a security constraint

Uploads already have their bounded byte buffer in a server action, validate signatures, generate a random owner-prefixed path and upload with `upsert:false`. Profile replacement/removal uses a compare-and-set path update, then attempts Storage cleanup. The extractor authenticates again, resolves ownership, downloads a bounded snapshot, hashes the original bytes before parsing, applies the unchanged contained parser, and returns normalized text plus SHA-256 and `resume-extraction-v1` only inside the server boundary.

**A path is not immutable merely because this action generates it randomly.** Current owner Storage policies permit UPDATE and deletion/reinsertion at the same path. Profiles are owner-editable through the Data API. A safe cache must detect changes outside the normal upload action too. Do not implement a path-only cache or trust browser-supplied hashes.

### Options

| Option | Benefits | Privacy/compatibility | Invalidation and cost |
|---|---|---|---|
| A. Owner-scoped normalized text | Reuse current scorer API directly; supports later tailoring without reparsing | Duplicates the most revealing data. Up to current 30,000 UTF-16 characters; UTF-8 byte size varies. Server-only access, RLS, deletion and retention required | Source/version change reparses; migration and lifecycle complexity; plaintext in public profiles is unacceptable |
| B. Owner-scoped prepared keyword evidence | Store only matching inputs needed now: deduplicated canonical tokens and an optional explicit resume-level signal | Recommended data payload. Still sensitive, not anonymized; loses sequence, prose, formatting and some context. Requires a versioned prepared-evidence adapter in 3E. Does not support future tailoring; that would separately re-extract on demand | Source/extractor/tokenizer/result version invalidates. Arrays/JSON overhead means storage is not guaranteed smaller than text |
| C. Hash + version cache envelope | Binds any A/B payload to exact bytes and extraction/result versions; rejects stale computations | Recommended identity envelope with B. Hash is an identifier, not extracted evidence or permission | Upload-time hash avoids needing an initial download just to discover identity; legacy sources need one safe download. A hash computed after download alone cannot save download cost |
| D. Request/process cache | Request-local duplicate reads can be avoided without persistence | Batch already prepares/extracts once. A per-process user cache is not a durable or dependable privacy/lifecycle boundary | Does not solve repeated navigation across serverless instances; no global in-memory user cache |

**Recommendation: B + C — one active, owner-scoped, versioned prepared-evidence row, backed by authoritative source generation and content hash.** Keep resume profile keywords and explicit profile experience fresh per request; they are not part of the persisted resume token snapshot. No normalized/raw resume text is stored for this feature. Future tailoring must get separate authorization/design; do not retain prose for hypothetical future needs.

### Proposed schema shape (not SQL or a migration)

Private schema, not part of the exposed Data API schemas:

| Relation | Proposed fields |
|---|---|
| `resume_sources` | `id uuid` (source revision), `user_id uuid` FK to auth.users ON DELETE CASCADE, bucket/path, authoritative Storage object ID and generation, `source_sha256`, lifecycle state, created_at/updated_at, uploaded_at |
| `resume_keyword_evidence` | `user_id` (one active row), `source_id` FK ON DELETE CASCADE, source_sha256, extractor_version, result_version, tokenizer_version, state, bounded canonical token array, optional explicit resume-level signal, created_at/updated_at/extracted_at, retry_after/lease_until, sanitized failure code |

Use a composite ownership foreign key so an evidence row cannot refer to another owner's source. Uniqueness binds owner/source/hash/version tuple. Ready rows require a complete valid payload and extracted_at; non-ready rows carry no usable old payload. Proposed result version is `keyword-evidence-v1`; current extractor version is `resume-extraction-v1`, and v2 canonicalization must have an explicit tokenizer version. Weight-only updates need not invalidate tokens, but alias/stopword/level-extraction changes must.

Payload checks should enforce unique bounded string tokens derived from the existing normalized-text limit, valid level enum/rank, source SHA-256 shape and a serialized size ceiling (proposed 256 KiB, to validate with worst-case fixtures in 3E). No profile fields, full sentences, Storage signed URLs, global shared scores or vectors enter the payload. Sensitive tokens and paths are not logged.

### Server-only access and RLS — a real tradeoff

RLS must require `user_id = auth.uid()` for read/write/delete and verify the source belongs to the same owner. Account foreign keys cascade deletion. The application must never become the table owner or receive BYPASSRLS.

**An authenticated browser and today's SSR Supabase client share the same JWT privileges.** Exposing a “read cached evidence” RPC to that role would also expose it to a browser, even if only server code calls it today. RLS alone prevents cross-user access, not same-owner client API access. A private schema alone is also insufficient if an exposed RPC returns its contents.

For strict server-only evidence with the existing TypeScript scorer, recommend a **dedicated backend-only Postgres connection using a minimally privileged, non-owner, NOBYPASSRLS runtime role**, with access limited to the private evidence/source relations and necessary owner-filtered source metadata. Authenticate with the existing Supabase verified claims first; bind that verified subject into transaction-local claims for `auth.uid()` policies. Use parameterized queries, transaction-local settings and guaranteed transaction cleanup so pooled connections cannot retain a prior user's identity. Deny anon/authenticated Data API grants/RPCs that return the payload. All browser-facing loader DTOs remain job fields plus integer score.

This adds a server database credential/driver and provisioning work in 3E, **not a service-role key**. Nothing is provisioned here. If that transport is not approved or cannot be proven RLS-safe, do not enable persistent reads; keep the existing safe extraction path. Moving a duplicate scorer into a privileged public RPC is not the recommended shortcut.

### Authoritative identity and upload-time hashing

1. The server can compute SHA-256 from the already-validated bounded upload buffer. Never accept a client-declared digest. Publish the new source record only after upload and profile compare-and-set succeed; bind it to the actual Storage object ID/generation.
2. Prefer an authoritative Storage generation/version visible through supported metadata to detect overwrites and same-path delete/reinsert. Verify the deployed Storage schema/API and mutation semantics before implementing cache hits. The current repo does not establish that a specific metadata field is available or sufficient.
3. On each lookup, verify the active profile path, owner, source revision, authoritative current object generation and all evidence versions. A generation-aware DB metadata join could avoid Storage body downloads; a supported metadata request is another option, adding unmeasured network latency. Timestamps alone are not an adequate identity guarantee.
4. If a trustworthy generation check is unavailable, require a separately reviewed immutable-source policy that also prevents delete/reinsert reuse, or fail closed to a miss. Random names, path strings, stored hashes and `upsert:false` alone are insufficient. This is a required 3E acceptance gate, not an assumption to postpone after enabling the cache.
5. On a miss, the existing extractor still computes the hash of the bytes it actually parsed. Compare with the expected source identity before publishing. A mismatch invalidates the source/evidence and cannot return an old result. Legacy uploads without trusted hash/generation get one authenticated backfill on access; no mass private-resume backfill.

### Lifecycle, concurrency and failure rules

- **Replacement:** profile path compare-and-set and old derived-data invalidation must be one DB transaction. A narrowly scoped trigger/function on the profile path change can ensure direct owner Data API updates also purge old source/evidence. Any privileged lifecycle function has fixed search_path, no arbitrary user argument, tightly scoped grants and only OLD-row owner deletion; review and test it separately. Do not use a service-role client in normal loaders.
- **Removal:** delete derived rows transactionally when the profile source is cleared, even if subsequent Storage cleanup fails. Keep existing honest cleanup warnings. Never serve the old evidence after the profile no longer references it.
- **Account deletion:** auth.users foreign keys cascade both private relations. This adds no new account-deletion endpoint or admin credential; test the actual account deletion lifecycle separately.
- **Storage changes outside the action:** authoritative generation mismatch or missing object invalidates the cache before any hit is returned. If immediate physical deletion on out-of-band Storage mutation is required, add a supported event/DB lifecycle hook in 3E; until it is proven, cache reuse for that mutable source must remain disabled. Do not silently rely on periodic cleanup to meet a strict deletion requirement.
- **In-flight work:** read owner/source/hash/version, acquire a short owner/source-scoped DB lease, parse outside the transaction, then conditionally publish only if the source and versions are still current. Replacement/deletion while parsing discards the result. Do not hold a DB transaction/lock during parsing.
- **Concurrent misses:** only the lease holder parses; other requests use the safe profile-only/unavailable fallback. Leases expire after bounded work/cleanup. Idempotent writes never recreate a deleted or replaced source.
- **States:** pending → ready or no_extractable_text/unsupported; transient failure stores only sanitized state and retry_after, not an indefinitely cached failure or raw error. Source/version change resets state. Cache/database failure must not break browsing or expose stale evidence.
- **Version changes:** extractor/normalizer, token canonicalization or result-contract changes cause misses and lazy recomputation. Profile keyword/seniority changes do not require reparsing the unchanged resume.
- **Retention:** keep only the active derived payload; delete historical payloads on replacement/removal. Account cascade handles active metadata. Backups require their documented retention/deletion policy; do not claim immediate erasure from backups. No user-global memory cache or cross-owner hash deduplication.

## Performance model and limits

The accepted v2 local no-parser run used the existing short synthetic workload on Windows Node 24.19.0:

| Jobs | Median wall ms | Median parent CPU ms |
|---:|---:|---:|
| 1 | 0.035 | 0.030 |
| 20 | 0.636 | 0.577 |
| 50 | 1.728 | 1.445 |
| 100 | 3.276 | 2.970 |

Evidence preparation was **0.018 ms** median; 20 long-description jobs took **45.599 ms**. Alias/level processing adds work, but ordinary matching remains low milliseconds; this is a noisy local measurement, not a production SLA or a controlled speed comparison to 3C.

Use existing measured extraction evidence: local PDF-backed Discover/Search/Saved medians approximately **520/502/579 ms**, with parsing dominating. Vercel **629/684 ms** smoke evidence validates parser-runtime scale, not total browsing latency. Parser limits, subprocess containment, heap and deadlines are unchanged.

- Current request: auth + profile/job DB + Storage download + hashing/parser/normalization + matching.
- Proposed validated hit: auth + profile/job DB + owner-scoped evidence/generation lookup + matching. No repeated body download or parse.
- Proposed miss: lookup/lease + current safe extraction + conditional store, or profile-only fallback when another request owns the lease.

The hit could remove roughly the measured half-second parser contribution for these synthetic PDFs. **Actual Storage/network/auth/DB lookup and end-to-end production latency remain unmeasured.** Do not invent a cached-request millisecond target or claim the new DB lookup is free. Cache misses, cold starts, large resumes, version changes and source mutations still cost work.

## Implementation boundary and exact next checkpoint

3D changes only deterministic scoring, the private profile-level read, minimal UI labeling, evaluation/tests and documentation. No extraction implementation, parser configuration, migration, new database credential, dependency or persisted state was introduced.

**3E — implement owner-scoped, versioned resume keyword-evidence reuse.** First prove server-only RLS-safe access and authoritative Storage generation/deletion invalidation with negative tests; then review the private schema/migration, lifecycle transactions and prepared-evidence adapter before enabling validated hits. Preserve profile-only fallback, derived scores, page-only batches and current parser/security bounds. If those access/identity gates cannot be satisfied, keep extraction reuse disabled rather than shipping a path-only cache.

## Final validation

- Focused calibration/evaluation/scorer/integration/hardening run: **192/192 passed**, zero failures/skips, with the network-denial preload.
- Focused resume extraction/parser/production-packaging run: **189/189 passed**, zero failures/skips, serially with the network-denial preload and a fresh production build.
- Full serial suite: **597/597 passed**, zero failures/skips (about 102 seconds). No resource-related failures or assertion/security-limit changes were needed.
- `npm run lint`: exit 0, zero errors; seven pre-existing warnings remain. The new report-helper warning was removed before the final run.
- `npm run build`: passed production compilation, TypeScript checking and all 16 generated pages.
- `git diff --check` plus checks on every new file: passed. The v1 snapshot's Git blob matches the starting scorer; original fixtures/results, parser/security files, migrations and dependencies remain unchanged.
- HEAD remains `1a45e75bdecea4ae76311cc56384e85278d4abdd` on `phase-3-ai`. No commit, deploy or merge was performed.
