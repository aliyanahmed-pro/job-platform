> Historical 3C record. The current runner now uses the 3D calibrated scorer. Preserve `observed.json`; reproduce v1 via `calibrate.mjs --compact` and `baseline-v1.ts`. See the [3D report](../../docs/PHASE_3D_CALIBRATION_AND_REUSE.md) for the current comparison and reuse design.


# Checkpoint 3C: keyword quality, latency, and semantic decision

Starting commit: `d7cadc02437e19007379284ab9bc0ec1bc764429` on `phase-3-ai` (clean tree).
Evaluation only: no production scorer/UI/parser changes, migrations, dependencies, provider calls, DB writes, or score persistence.

## Decision

**NO-GO: keep keyword matching for the MVP; do not implement pgvector next.**

This is a decision to defer schema/provider complexity, **not** a claim that 47.2% band agreement is adequate general relevance quality. Current exact-overlap behavior is useful as an advisory signal and preserves browsing when unavailable, but the number is not calibrated overall role relevance, qualification certainty, or hiring probability. Do not promote it into ranking, exclusion, or automated decisions.

Five of 19 mismatches concern title synonyms or acronym expansion, the clearest potential embedding benefit. Other failures involve fixed weights/missing evidence, token limits, seniority, domain specificity, sparse evidence, and related-but-distinct skills. Cosine similarity does not reliably solve these and can worsen related-skill false positives. This stress-oriented fixture set cannot establish how frequent these failures are in the actual job corpus. No embedding model or semantic score has been evaluated; a measured quality uplift is absent.

Repeated parsing is the demonstrated latency target. Persisting an embedding could avoid repeated parsing, but owner-scoped versioned extraction reuse can do the same without an embedding provider or vector schema. Address the smaller known problems before choosing pgvector.

**Exact next checkpoint: 3D — keyword-score calibration and owner-scoped extraction-reuse design.** Review the score's meaning/missing-channel behavior and seniority/domain limitations, add held-out synthetic contextual synonym cases, compare a bounded deterministic baseline, and design (not automatically deploy) a versioned extraction store. Preserve current limits and no-ranking behavior. A subsequent semantic experiment should use the same frozen bands plus held-out fixtures and demonstrate a useful reduction in severe misses without new false highs before any provider choice or schema migration.

## Reproduce offline

From the repository root, with the existing Node 24 dependencies installed:

```powershell
node --import ./tests/fixtures/resume/no-network-preload.mjs evaluation/keyword-match/run.mjs --quality-only
node --import ./tests/fixtures/resume/no-network-preload.mjs evaluation/keyword-match/run.mjs
node --import ./tests/fixtures/resume/no-network-preload.mjs --test --test-concurrency=1 tests/keyword-match-evaluation.test.mjs
```

`--no-parser` runs quality, matching, and mocked helper/loader timings without child processes. No arbitrary input paths are accepted. Output goes to stdout; the runner never writes data. [observed.json](observed.json) records the complete final run. [fixtures.mjs](fixtures.mjs) defines every profile keyword list, synthetic resume string, title/description, expectation and rationale. Fixtures were authored before scoring; no bands or expectations were adjusted to make results agree.

The import allowlist excludes actual auth/Supabase clients, environment files, AI modules, and arbitrary file paths. DB writes throw. Real helper/loader/adapter modules execute against synthetic records. PDF runs use the real extractor, hashing, normalization, bounded Storage reader, and parser subprocess, replacing only auth/profile/Storage transport with local controlled inputs. The existing network-denial preload covers the runner and every parser child. Child heap/environment/IPC/timeout/cleanup behavior is preserved. No private resume or production system is accessed.

## Quality methodology

36 hand-authored English synthetic fixtures, intentionally enriched for edge cases; this is an engineering benchmark, not a random sample, user study, fairness evaluation, or scientific ground truth. Several controls share evidence and are not independent observations. Each fixture expects one broad topical-relevance band:

| Band | Score interpretation frozen before execution |
|---|---|
| NONE | 0 |
| LOW | 1–34 |
| MEDIUM | 35–69 |
| HIGH | 70–100 |

These thresholds are diagnostic only and are not added to the UI. Expected relevance is independent of v1's channel caps; consequently a clearly relevant resume-only candidate can expose a weighting mismatch. Sparse/related/seniority bands involve judgment; rationales are reviewable. The one-word exact controls check mechanics; `sparse-relevant` separately tests uncertainty about role context. No threshold sweeps or post-hoc tuning were performed.

Agreement: **17/36 (47.2%)**. Any-band overestimates: **5/36 (13.9%)**. Any-band underestimates: **14/36 (38.9%)**.
A *severe false high* means observed HIGH with expected LOW/NONE: **1/36 (2.8%)**.
A *severe false low* means expected HIGH with observed LOW/NONE: **8/36 (22.2%)**.
Adjacent-band errors are counted in over/underestimates, not severe errors. Tags overlap; do not sum tag counts.

- Title synonyms: **2/2 fail**, each 15/100. Shared “software” yields a little resume credit; the phrase match fails.
- Acronym expansions: **3/3 fail**, each 0/100; the exact-acronym control passes.
- Strict substring controls: **0/3 false positives** (Java/JavaScript, C/React, SQL/NoSQL). C/C++ is a separate limited-transfer case: 0 versus expected LOW, not a substring false positive.
- Junior/principal: **78/100 versus LOW**, despite explicit junior and senior responsibility text. The schema has experience fields, but this scorer accepts only title/description and keywords/resume, not structured seniority.
- Frontend/accounting: correctly 0. Generic skills/accounting: **50 versus LOW**. Construction project management: **82 versus MEDIUM**.
- Exact multi-word/dotted skills, punctuation/case, and repetition controls pass. Repeated description keywords do not inflate the exact baseline.
- Missing profile: exact resume evidence reaches 30; profile-only exact title reaches 70. Full description-only overlap reaches 35–58 in these fixtures.
- Negated resume evidence still earns 30. It happens to fit LOW because of the channel cap, **not** because negation is understood.
- Long noise dilutes scores; over-limit text is ignored by design. Do not relax safety/work bounds to improve benchmark agreement.

| Fixture | Expected | Score | Observed | Mismatch explanation |
|---|---|---:|---|---|
| exact-frontend | HIGH | 100 | HIGH | Agreement; see fixture rationale. |
| realistic-frontend | HIGH | 58 | MEDIUM | Weighting: all profile matches occur in the description. |
| engineer-developer | HIGH | 15 | LOW | Synonym: no engineer/developer equivalence. |
| developer-engineer | HIGH | 15 | LOW | Synonym: same failure in the reverse direction. |
| machine-learning-ml | HIGH | 0 | NONE | Acronym: no expansion from ML. |
| artificial-intelligence-ai | HIGH | 0 | NONE | Acronym: no expansion from AI. |
| customer-management-crm | HIGH | 0 | NONE | Acronym: no expansion from CRM. |
| java-javascript | NONE | 0 | NONE | Agreement; see fixture rationale. |
| c-cpp | LOW | 0 | NONE | Noise/token + related skills: C is excluded; limited language transfer is not modeled. |
| react-native | MEDIUM | 77 | HIGH | Other: token-level React matches do not distinguish native/mobile requirements. |
| c-react | NONE | 0 | NONE | Agreement; see fixture rationale. |
| sql-nosql | NONE | 0 | NONE | Agreement; see fixture rationale. |
| node-dot | HIGH | 100 | HIGH | Agreement; see fixture rationale. |
| next-dot | HIGH | 100 | HIGH | Agreement; see fixture rationale. |
| machine-learning-exact | HIGH | 100 | HIGH | Agreement; see fixture rationale. |
| data-analysis | HIGH | 100 | HIGH | Agreement; see fixture rationale. |
| junior-principal | LOW | 78 | HIGH | Seniority: helper does not consume structured experience_level; stack dominates. |
| frontend-accounting | NONE | 0 | NONE | Agreement; see fixture rationale. |
| generic-skills-domain | LOW | 50 | MEDIUM | Domain: generic transferable terms dominate missing accounting evidence. |
| transferable-manager | MEDIUM | 82 | HIGH | Domain: shared project-management phrase outweighs missing construction evidence. |
| sparse-relevant | MEDIUM | 100 | HIGH | Other: sparse evidence can saturate both coverage denominators. |
| sparse-unknown | NONE | 0 | NONE | Agreement; see fixture rationale. |
| missing-resume | HIGH | 70 | HIGH | Agreement; see fixture rationale. |
| missing-profile | HIGH | 30 | LOW | Weighting: missing profile channel is not reweighted; resume maximum is 30. |
| resume-only-partial | MEDIUM | 20 | LOW | Weighting: partial resume-only overlap cannot reach MEDIUM here. |
| profile-only-description | HIGH | 35 | MEDIUM | Weighting: description-only profile evidence reaches at most 35. |
| title-heavy | HIGH | 100 | HIGH | Agreement; see fixture rationale. |
| description-heavy | HIGH | 50 | MEDIUM | Weighting: description discount and unmatched generic title reduce full skill overlap. |
| repeated-keywords | HIGH | 100 | HIGH | Agreement; see fixture rationale. |
| noisy-description | HIGH | 35 | MEDIUM | Noise/token: distinct irrelevant tokens dilute resume coverage. |
| acronym-exact | HIGH | 100 | HIGH | Agreement; see fixture rationale. |
| case-punctuation | HIGH | 100 | HIGH | Agreement; see fixture rationale. |
| single-letter-c | HIGH | 0 | NONE | Noise/token: useful-token rule excludes exact single-letter C. |
| negated-evidence | LOW | 30 | LOW | Agreement; see fixture rationale. |
| missing-both | NONE | 0 | NONE | Agreement; see fixture rationale. |
| oversized-description | HIGH | 0 | NONE | Noise/token: >50,000-character field is intentionally ignored whole. |

## Local latency evidence

Final run: Node v24.19.0, Windows x64, ~3.75 GiB physical memory. About 267 MiB was free at inspection; an existing dev server remained running. This is a shared, memory-constrained workstation, not an isolated performance lab. Report observed ranges rather than interpreting route-to-route differences causally. No parser failures occurred. The 50-job wall median exceeding the 100-job median is retained as scheduling/measurement variability; parent CPU medians scale more sensibly. It is not evidence that larger batches are faster.

Short workload: 35-character title, 117-character description, 99-character resume, 4 keywords. Compilation and fixture construction are outside timers. Pure scorer uses 10 warmups, 9 samples; each sample averages 10,000/1,000/400/200 calls for 1/20/50/100 jobs. Parent CPU uses `process.cpuUsage`; its aggregate counters are coarse and exclude parser children. Timings include actual normalization.

| Jobs | Median wall ms/batch | Observed wall range ms/batch | Median parent CPU ms/batch |
|---:|---:|---:|---:|
| 1 | 0.034 | 0.023–0.051 | 0.024 |
| 20 | 0.356 | 0.270–1.214 | 0.282 |
| 50 | 2.354 | 1.221–8.620 | 0.665 |
| 100 | 1.483 | 0.891–3.092 | 1.095 |

Evidence preparation: median **0.011 ms wall**, **0.010 ms parent CPU**. Measured by calling the unmodified batch scorer with zero jobs: it still executes private `prepareEvidence` once, plus trivial empty-array overhead. Job title/description tokenization is not separately exported and remains included in the batch totals.

Long-description stress: 20 jobs, **42525 characters/job**, below the unchanged 50,000-character limit: median **27.965 ms wall**, range **22.914–30.972 ms**, median **28.200 ms parent CPU**. Five averaged samples of five calls, ten warmups. Repeated synthetic boilerplate stresses tokenization, not realistic document diversity; the quality fixture separately uses many distinct noise tokens. Other near-limit inputs and 100-job long-text combinations were not timed. An initial over-limit stress setup was corrected before recording this artifact; a test now ensures the stress input exercises scoring.

Mocked helper, 20 jobs, one warmup + nine observed calls:

| Path | Median ms | Range ms | What is excluded |
|---|---:|---:|---|
| profile-only | 0.636 | 0.357–1.618 | Real auth, profile fetch, download and parsing |
| text | 0.370 | 0.301–1.486 | Real auth, profile fetch, download and parsing |
| unavailable | 0.489 | 0.378–0.869 | Real auth, profile fetch, download and parsing |

“Unavailable” is an immediate synthetic timeout **result**, not a measurement of waiting for the real 5-second timeout. “Profile-only” returns `no_resume`; “text” returns already-extracted synthetic text.

Repeated real loader logic, mocked transport, one warmup + nine calls:

| Route | Jobs/call | Median ms | Range ms |
|---|---:|---:|---:|
| discover | 50 | 1.600 | 0.936–2.274 |
| search | 20 | 0.573 | 0.388–0.628 |
| saved | 20 | 0.774 | 0.641–1.242 |

Each call invoked the helper and extraction stub once. No cross-request reuse appeared. These mocks test timing/control flow, not actual PostgREST/RLS performance; existing 3B tests cover query correctness.

Real local synthetic PDF path, five calls per route, a fresh contained child for every call, no discarded warmup:

| Path | Total median ms | Total min–max ms | Extraction median ms | Parser median ms | Extractions |
|---|---:|---:|---:|---:|---:|
| helper | 594.673 | 455.342–1265.719 | 594.256 | 593.812 | 5 |
| discover | 519.697 | 449.266–628.130 | 517.762 | 517.232 | 5 |
| search | 502.440 | 415.837–744.041 | 501.700 | 501.345 | 5 |
| saved | 578.501 | 523.949–784.200 | 577.400 | 576.530 | 5 |

Extraction timing encloses authenticated-flow mocks, local stream reading/allocation, hashing, subprocess parse/close and normalization. Parser timing includes child startup/imports/IPC and confirmed completion. Timers nest; do **not** add them together or subtract independent medians as an exact overhead estimate. It is not just PDF CPU time.

The previously recorded Vercel Node 24 Preview smoke runs were approximately **684 ms and 629 ms** for fixed synthetic PDF parser-runtime smoke work. They establish deployability/runtime scale only, **not end-to-end browsing latency**. No new Vercel or Supabase requests were made.

**Impact:** for these local inputs, awaiting extraction adds roughly half a second per loader invocation instead of sub-/low-millisecond matching. Five repeated navigations perform five parses (roughly 2.5–2.9 seconds of aggregate parser work using route medians), not one shared parse. This is a materially visible incremental cost in the controlled path. Actual browsing impact remains unmeasured: real auth, DB queries/counts/RLS, Storage transfer, Vercel cold starts, contention and rendering are excluded. PDF size/content also matters. The existing 10-second download, 5-second parser and cleanup deadlines bound specific phases, not a universal end-to-end SLA. Same-process parser contention can return unavailable; keyword/profile fallback must continue.

## Optimization options — proposals only

| Option | Privacy/storage | Invalidation/recomputation | Complexity and limits |
|---|---|---|---|
| Request-local authenticated extraction memo | No new persistence; scope memo to verified owner and the current request | Discard at request end; different requests still parse | Low; current one-loader batch already extracts once, so little navigation benefit |
| Owner-scoped normalized extraction store | Duplicates sensitive resume content; restricted server access, RLS/ownership defense, no client payload/logs; retention/deletion needed | Key by immutable upload revision + content hash + extractor/normalizer version; deletion/replacement/version change invalidates | Moderate migration and lifecycle work; raw text storage up to current 30,000-character normalized limit, plus row/index/backup overhead |
| Hash/versioned extraction result | A hash is an identity key, not a replacement for extracted evidence; store status and bounded text or evidence privately | Existing hash is obtained after download; hash alone cannot avoid downloading. Attach upload revision/immutable object identity before read; same-path overwrites must invalidate | Moderate; reject stale in-flight extraction with compare-and-set against current resume version; avoid caching transient failure forever |
| Owner-scoped normalized keyword evidence | Tokens remain sensitive personal derived data, not anonymized data; often smaller than whole text | Include scorer/tokenizer version, resume version/hash and profile-keyword revision as applicable | Moderate; avoids browser-request parsing but changes versioned data contract; phrase/negation meaning can be lost |
| Embeddings once per resume/job | Treat resume-derived vectors as sensitive personal derived data; not anonymous or safe to expose | Resume/profile/job edits and model/dimension/preprocessing changes require regeneration | Highest complexity: provider or local model compute, queue/retries, versioning, storage, RLS, backfill. Persistence, not vector math itself, avoids repeat parsing |

Preferred design direction is versioned owner-scoped evidence reuse, keeping extraction bounded and off repeated browsing requests. Reuse the existing safe extractor. Verify the current resume revision before attaching an asynchronous result; remove all derived records when a resume/account is removed or replaced. Profile evidence changes independently of resume content. Use explicit retention, access controls and deletion behavior including backups; no global in-memory user cache. No option is implemented in 3C.

## Conditional semantic/pgvector architecture

The blueprint intends Supabase Postgres plus pgvector. The repository currently has no `vector` extension migration, vector columns/tables, embedding dimensions, model metadata, queue, or embedding client dependency. The authenticated SSR client uses Supabase session cookies; deployed Next.js uses Vercel Node 24. Profiles are owner-scoped under RLS, resume Storage is private under owner folders, and jobs are readable when curated/shared or owned by the requesting user. Jobs already include `experience_level`, title/description, ownership, timestamps and a legacy shared `match_score`. Profile fields include keywords, experience level and a resume Storage path; there is no extracted-text/evidence column.

pgvector is compatible with the intended Supabase/Postgres approach **in principle**; this offline audit does not verify the actual project's installed extensions, Postgres/extension versions, enabled schema, index limits or migration permissions. Those are explicit preflight checks if implementation is approved. No live capability claim is made.

If a later measured semantic comparison justifies it:

1. Enable the supported `vector` extension through a reviewed migration only after version/grant checks. Prefer separate `job_embeddings` and owner-scoped `candidate_embeddings` tables, not additions to `jobs.*`/public profile projections. Keep `jobs.match_score` untouched.
2. Define a model adapter returning a vector plus immutable model identifier, dimensions `D`, preprocessing version, source content hash/revision and generation status/time. No provider, API key or fixed `D` is chosen here. Different model/dimension versions cannot be compared; switching versions requires separate compatible storage/indexes and a backfill before activation.
3. Store one reusable vector per visible job/model/source revision; curated jobs are computed once by a trusted process, private imports only under their owner's authorization. Candidate vectors incorporate selected profile/resume evidence and remain owned by that authenticated user. Do not store user-specific match scores on shared job rows.
4. Use a private/restricted schema and server-side score-only interface; avoid vectors/text in Data API wildcard projections. Enforce owner visibility and current job visibility on every join/RPC. Derive identity from verified auth, not parameters. Preserve RLS with invoker semantics where feasible; any privileged function needs a fixed search path and explicit ownership/job-visibility checks. Browser grants and service-role bypass require separate security review.
5. Initial query shape: pass **only current authorized page/batch IDs**, join compatible current job/candidate vectors, compute cosine distance `<=>`, and merge transient scores by job ID without changing feed order. Scoring 20–50 known IDs need not introduce an ANN index. Global semantic retrieval/ranking would be a separate product decision requiring filtered RLS-safe index/query validation.
6. Raw cosine similarity `1 - distance` is not automatically a calibrated 0–100 relevance score and is never a hiring probability. Evaluate calibration/hybrid weighting and misleading related-skill matches against held-out cases before displaying it.
7. Backfill curated jobs in bounded, resumable, idempotent batches; enqueue private jobs/resumes only with owner authorization. Recompute on meaningful title/description, profile or resume edits; compare source revisions before publishing results. Track model migrations and stale rows, delete orphaned vectors, and constrain queue retries/budgets.
8. Missing, stale, incompatible or failed embeddings and provider outages use the existing deterministic keyword path without blocking browsing. Embedding generation should occur on authorized source change, not in a card-render or browsing request.
9. Vector storage is roughly `4 × D` bytes per float32 vector before row/index/metadata/backup overhead; index cost grows with corpus size. Model compute, rate limits, retries, provider handling of personal text (if chosen), deletion, operational monitoring and score drift add costs independent of pgvector itself.
10. Benefits are plausible contextual synonym/acronym recall and retrieval beyond exact wording. Limits remain: adjacent technologies can be confused; seniority, sparse evidence, credential/domain requirements and negation are not guaranteed to improve. A provider-free local model could avoid external disclosure but still adds compute/model distribution/versioning complexity.

No embedding quality/cost comparison was performed and no model was selected. Keep the current keyword-only architecture while gathering the evidence needed for a later semantic decision.
