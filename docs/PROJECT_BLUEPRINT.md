# Job Platform — Project Blueprint

## 1. Product Vision & Target Users

### Vision

An AI-assisted job-search platform that transforms the overwhelming job hunt into a focused, organized, and empowering experience. Inspired by the swipe-to-decide mechanic common in modern discovery apps, it lets users move fast through job listings — saving only what excites them — while AI helps polish their applications and surface the best-fit roles. Everything stays in the user's control: no bots, no auto-apply, no black-box apply-tracking that submits behind their back.

### Target Users

| Persona | Needs |
|---|---|
| **Active job seekers** (1–6 months in market) | Fast discovery, easy apply tracking, organized pipeline |
| **Passive candidates** (open to opportunities, not searching full-time) | Low-effort discovery, curated matches, privacy |
| **Career switchers** | Filter by transferable skills, resume-tailoring guidance |
| **Recent graduates** | No prior experience tracking, AI cover-letter help |

### Core Principle

> User agency is paramount. The platform surfaces, organizes, and advises — but the user always initiates every application.

---

## 2. Feature Tiers

### V1 / MVP (Must-Have)

- Email + password auth (Supabase Auth)
- User profile with name, headline, location, bio
- Resume/CV PDF upload to Supabase Storage; profile displays the stored file URL
- Job discovery card feed — one card at a time (Pass / Save)
- Basic search by keyword + location
- Saved jobs list (unfiltered)
- Application record: job title, company, date applied, status (Wishlist / Applied / Interview / Offer / Rejected)
- Application timeline/notes per job
- Supabase email invite to connect (per-application communication log)

### V1.5 (Polish & Repeatable Use)

- Advanced filters: job type (full-time/part-time/contract), experience level, salary range, remote/hybrid/onsite, posted date
- Skipped jobs list (jobs you passed on; can un-skip)
- Bulk import jobs from pasted content or CSV (provider-neutral; no scraping)
- Application status dashboard (kanban-style view)
- Email/communication log per application (sent/received, dates, content snippets)
- AI resume tailored to a specific job posting (generates a targeted summary)
- AI cover letter draft generation
- AI job-match score (how well a job fits the user's profile/resume)
- Profile completeness indicator + prompts to complete profile

### Future (V2+)

- AI job-alert summarization (daily digest email of top matches)
- Job-board aggregator pull (Indeed, LinkedIn, Glassdoor via official APIs)
- Interview preparation notes and calendar integration
- Salary negotiation tracker
- Collaborative apply tracking (share a job pipeline with a career coach or friend)
- Subscription/credits system (see §18)
- Admin/ops dashboard (see §19)
- Social proof features (anonymized application stats: "73% of users with this profile heard back within 2 weeks")

---

## 3. Authentication & Onboarding

### Auth Flow

- **Provider**: Supabase Auth (email/password; OAuth providers can be added in V1.5)
- **Session**: Supabase managed session cookies (stateless JWT, httpOnly, secure)
- **Protected routes**: All routes except `/auth/login`, `/auth/signup`, and `/` require an active session. The proxy (`proxy.ts`) handles redirect to login for unauthenticated requests.
- **Email confirmation**: Optional; configured via Supabase Auth settings (enable confirm email in production)

### Onboarding (3 screens, post-signup)

1. **Create Profile** — name, desired job title, location (city/country), remote preference
2. **Upload Resume** — drag-and-drop or file picker; stored in Supabase Storage bucket `resumes`; user can skip
3. **Job Preferences** — keywords (roles), job type, experience level. These seed the initial discovery feed.

Onboarding results are stored in the `profiles` table immediately; the resume `storage_path` is stored once the upload completes.

---

## 4. Resume/CV Upload & Profile

### Storage

- **Bucket**: `resumes` (private, RLS-enabled)
- **Allowed types**: `application/pdf`, `application/msword`, `application/vnd.openxmlformats-officedocument.wordprocessingml.document`
- **Max size**: 10 MB
- **Path convention**: `resumes/{user_id}/{filename}` — user can upload one active resume; re-uploading replaces the old file
- **Server-side validation**: MIME type must be validated server-side (not just client-side). Check the file's magic bytes (`%PDF-` for PDF, `D0 CF 11 E0` for .doc, `PK` for .docx) before accepting the upload. Reject anything that doesn't match.

### Profile Table (`profiles`)

| Field | Type | Notes |
|---|---|---|
| `id` | `uuid` | FK → `auth.users.id` |
| `full_name` | `text` | Required |
| `headline` | `text` | e.g. "Senior Frontend Engineer" |
| `location` | `text` | Free-form or structured (city, country) |
| `bio` | `text` | Short summary |
| `resume_storage_path` | `text` | Internal storage path (NOT a signed URL — signed URLs are generated on-demand at render time; see below) |
| `preferred_job_types` | `text[]` | Array of job type tags |
| `preferred_locations` | `text[]` | Preferred locations/regions |
| `experience_level` | `enum` | entry / mid / senior / lead |
| `desired_salary_min` | `integer` | Optional annual salary floor |
| `desired_salary_max` | `integer` | Optional annual salary ceiling |
| `job_preferences_keywords` | `text[]` | Seed keywords for discovery |
| `profile_completeness` | `integer` | 0–100 score, computed |
| `created_at` | `timestamptz` | |
| `updated_at` | `timestamptz` | |

> **Signed URL policy**: Never persist a signed URL in the database. `profiles.resume_url` has been removed from this schema. Signed URLs must be generated on-demand when the authenticated owner requests their own resume, using a short TTL (15 minutes) and a one-time-use or cached-token pattern. This prevents stale URLs from leaking and ensures expiry is enforced.

---

## 5. Job Discovery Cards

### UX

- Single card shown at a time, filling the viewport
- Card displays: company logo (via Clearbit or placeholder), job title, company name, location, salary range (if available), remote/onsite badge, first 2–3 bullet points of the description, posted date
- **Pass** (left swipe / ✗ button): job moves to `skipped_jobs`; next card loads
- **Save** (right swipe / ★ button): job moves to `saved_jobs`; next card loads
- Keyboard support: `←` Pass, `→` Save, `Space` to expand card
- Card expansion: clicking the card flips/expands it to show full description

### Data Model

Jobs are either (a) imported manually by the user or (b) pulled from an aggregated job source. Each job lives in the `jobs` table. The user's disposition toward a job (passed/saved/applied) lives in `job_actions`.

### Pass / Save Mechanics

1. User taps Pass or Save on a job card
2. A server action (`saveJobAction` / `passJobAction`) writes a row to `job_actions` with `action` = `passed` | `saved`
3. The card is removed from view; the next unacted-on job in the feed is shown
4. Swipe state is optimistic — UI updates immediately; if the server action fails, revert and show an error toast

---

## 6. Search & Filters

### Search

- Route: `/search` (authenticated)
- Full-text search on `jobs.title` and `jobs.description` using Supabase `to_tsvector` / `text_search`
- Debounced input (300 ms); results stream in via server component with `use cache`
- Paginated results (20 per page, infinite scroll via `use link status` or Intersection Observer)

### Filters

| Filter | Field | Type |
|---|---|---|
| Keywords | `title`, `description` | text search |
| Location | `jobs.location` | text + geo approximation |
| Job Type | `jobs.job_type` | `full_time \| part_time \| contract \| internship` |
| Experience Level | `jobs.experience_level` | `entry \| mid \| senior \| lead` |
| Salary Range | `jobs.salary_min`, `jobs.salary_max` | numeric range |
| Work Mode | `jobs.work_mode` | `remote \| hybrid \| onsite` |
| Posted Within | `jobs.posted_at` | last 24h / 7d / 30d / any |

- Filter state stored in URL search params for shareability
- Filters apply to the card feed AND the search results page

---

## 7. Skipped & Saved Jobs

### Saved Jobs (`/saved`)

- List view of all jobs the user has saved (action = `saved`)
- Each row: company logo, title, company, location, saved date, quick-apply button
- Sort by: date saved (default), company name, job title
- "Unsave" action moves job back to discovery feed or marks action as deleted

### Skipped Jobs (`/skipped`)

- List view of all jobs the user has passed on
- "Revisit" action changes action from `passed` → `null`, making the job reappear in the discovery feed
- Sort by: date passed (default), company name

---

## 8. Job Import

### Manual Add

- `/jobs/new` — form with fields: title, company, location, description, salary range, job URL, job type, work mode
- Creates a new row in `jobs` with `source` = `user_imported`
- User can mark as saved/apply immediately after import

### LinkedIn / Job Board URL — User-Pasted Import

> **⚠️ Scraping restriction**: Automated scraping of LinkedIn, Indeed, Glassdoor, or other job boards violates their Terms of Service and is strictly excluded from this project. This feature does not call or fetch the job board URL at all.

- User opens the job URL in their own browser, copies the job details, and pastes them into the import form
- `/jobs/import` provides a structured paste form (or pre-filled template) so the user can paste title, company, location, and description
- On submission, a row is written to `jobs` with `source` = `user_pasted`
- In V2+, the project may use **official, licensed job-board APIs** (LinkedIn Marketing, Indeed Publisher, etc.) to pull jobs — these must be built via a dedicated route handler behind auth, not user-facing scraping

### CSV Import

- `/jobs/import` — CSV upload
- Expected columns: `title`, `company`, `location`, `description`, `salary_min`, `salary_max`, `job_url`
- Server action parses and bulk-inserts rows into `jobs` with `source` = `csv_imported`
- **Hard cap: 500 rows maximum.** Rows beyond 500 are rejected with a clear error; this prevents abuse and accidental oversized uploads.
- Batch size: 50 rows per insert to avoid overload
- Returns a summary: X jobs imported, Y skipped (duplicates), Z errors

---

## 9. Applications & Application Tracking

### Recording an Application

- From a saved job card, user clicks **Apply** — opens an `Applications` form panel:
  - Target job (pre-filled from the card)
  - Date applied (defaults to today)
  - Current status (see enum below)
  - Notes (free text)
  - External apply URL (if applying directly on company site; stored as reference)
- On submit, a row is written to `applications`

### Status Enum

```
wishlist → applied → interview → offer → hired
                ↙          ↘
         no_response       rejected
                ↘
             withdrawn
```

- **`no_response`** — Applied, but no communication from the employer after a reasonable period (user-settable timeout, e.g., 3 weeks).
- **`withdrawn`** — User explicitly withdrew the application (e.g., accepted another offer, role changed).
- Both are terminal states alongside `hired` and `rejected`.
- The kanban board includes columns for `no_response` and `withdrawn` so the pipeline reflects reality, not a linear happy path.

### Application Record (`applications`)

| Field | Type | Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `user_id` | `uuid` | FK → `auth.users.id` |
| `job_id` | `uuid` | FK → `jobs.id` (nullable for manual entries) |
| `applied_at` | `date` | |
| `status` | `application_status` | `wishlist \| applied \| interview \| offer \| hired \| rejected \| no_response \| withdrawn` |
| `notes` | `text` | User notes |
| `external_apply_url` | `text` | Link to company's apply page |
| `ai_resume_tailoring` | `text` | AI-generated tailored summary for this specific job; nullable |
| `ai_cover_letter_draft` | `text` | AI-generated cover letter draft; nullable |
| `created_at` | `timestamptz` | |
| `updated_at` | `timestamptz` | |

### Dashboard View (`/applications`)

- Kanban board with columns = status buckets
- Each card: job title, company, applied date, next action due (if any)
- Quick-update: drag card between columns to change status
- List view toggle available

---

## 10. Email/Communication Tracking

### Communication Log Entry (`application_communications`)

| Field | Type | Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `user_id` | `uuid` | FK → `auth.users.id` |
| `application_id` | `uuid` | FK → `applications.id` |
| `direction` | `enum` | `inbound \| outbound` |
| `subject` | `text` | |
| `content_snippet` | `text` | First 500 chars of the email body |
| `communication_date` | `date` | |
| `created_at` | `timestamptz` | |

- User manually logs emails they sent or received related to an application
- List view per application showing all logged communications chronologically
- No email integration (no reading actual inbox); user pastes/copies the content

---

## 11. AI Job Matching & Application Assistance

> All AI features are advisory. The user reviews and edits all AI output before any use.

### AI Job-Match Score

- **Current implementation:** authenticated, derived deterministic keyword matching (Checkpoints 3A/3B), displayed as `Keyword match` only when available (3D wording). It does not change job ordering or persist personalized scores.
- **3C architecture decision:** keep keyword matching for the MVP while addressing demonstrated calibration and repeated-extraction costs. Semantic/pgvector implementation is deferred.
- **Conditional future proposal:** model-versioned profile/resume and job embeddings with cosine similarity, owner-safe storage/RLS and keyword fallback. Raw cosine similarity is not automatically a calibrated 0–100 score. See the 3C evaluation below before selecting a model, provider or migration.


#### Personalized Keyword Match Foundation (Checkpoint 3A)

- **Scope:** Pure deterministic keyword fallback plus an authenticated, server-only batch helper; UI/loader integration is covered by Checkpoint 3B below. No embeddings, pgvector, provider calls, migrations, or score persistence.
- **Formula:** Round and clamp `70 × P + 30 × R` to integer 0–100. `P` is average coverage of distinct profile keyword phrases: title match = 1, description-only match = 0.5, absent = 0. `R` is resume coverage of distinct useful job tokens, weighted 2 for title tokens and 1 for description-only tokens. Repeated occurrences add no credit. Missing channels contribute zero without reweighting (profile-only maximum 70; resume-only maximum 30).
- **Normalization:** NFKC, lowercase, normalized whitespace, punctuation-separated tokens, exact token/phrase boundaries, and deduplicated keywords/tokens. Internal dots and C++/C# suffixes are retained. Useful tokens require at least two characters and a letter; a small fixed English stop list reduces boilerplate. Profile phrases retain connecting words. No stemming, synonyms, inferred qualifications, or single-letter skill support.
- **Bounds:** Ignore oversized fields whole: title 1,000, description 50,000, resume 30,000, keyword 100 UTF-16 characters (before and after normalization). Inspect the first 100 keyword entries before deduplication. The server helper accepts at most 100 trusted, RLS-loaded jobs per invocation; larger batches return unavailable.
- **Privacy and reuse:** Return only `jobId` and `personalizedMatchScore`. Load current-user keywords and call the existing safe resume extractor once per batch; normalize evidence once. Missing/failed extraction falls back to profile evidence, and profile failures allow resume-only evidence. Authentication failures return no scores; errors and raw text are not logged or returned. No cross-request cache. The extractor retains its independent authentication, profile-path read, ownership checks, and unchanged 5000 ms parser deadline.
- **Shared-score audit:** Existing `jobs.match_score` maps to `Job.matchScore` and appears in Discover and shared cards used by Search/Saved; mock jobs also contain demo scores. Manual/pasted and CSV inserts set it to null. Personalized scoring never writes or replaces these fields; the 3A foundation left UI unchanged; 3B replaces shared-score display below.
- **Next checkpoint:** 3B — integrate derived personalized scores into authenticated Discover/Search/Saved loaders and UI, with one batch per request, pagination for larger Saved lists, clear keyword-score labeling, and unavailable-state/latency handling. Repeated requests may each download/parse once; bounded extraction latency must be considered before enabling browsing integration. Semantic similarity and pgvector remain deferred.

#### Personalized Match Score Integration (Checkpoint 3B)

- **Loaders:** Discover scores its filtered/unacted batch (maximum 50); Search scores only its current 20-job page. Filters, counts, ordering, and Save/Pass behavior remain intact. No score-based ordering.
- **Saved pagination:** Explicit 20-job pages using the same page bounds as Search, with URL-controlled page, date/company/title sort, and direction. An authenticated inner join counts only visible saved jobs; global sorting precedes pagination, with job ID as a stable tie-breaker. No 100-job truncation. Unsave refreshes membership/counts; out-of-range pages redirect to the last valid page.
- **Derived data and UI:** `PersonalizedJob` carries `personalizedMatchScore` separately from legacy `Job.matchScore`. A server-only adapter calls the 3A helper once per nonempty returned batch and merges by ID. Shared/demo scores are stripped from these loader results. Cards and Discover previews display only valid integers as `N/100 Your match`; unavailable scores stay hidden without a shared-score fallback.
- **Failure/privacy:** Scoring failures leave jobs usable. Existing profile-only/resume-only fallbacks remain unchanged. Only IDs and scores leave the private scoring boundary; no resume text, Storage paths/URLs, provider calls, score persistence, or cross-user/global cache is added. Production parser/security limits are unchanged.
- **Performance:** At most one extraction attempt per loader invocation, reused for the returned batch; empty/failed job loads do not score. Page navigation, filter/sort changes, and refreshes can each download/parse again. Existing download/parser deadlines can add latency; cross-request reuse remains a future privacy-scoped optimization.
- **Next checkpoint:** 3C — evaluate keyword-match quality and latency, then make an explicit semantic/pgvector go/no-go decision. Embeddings, semantic ranking, explanations, and score persistence remain deferred.

#### Keyword Quality and Latency Evaluation (Checkpoint 3C)

- **Decision: NO-GO — keep keyword matching for the MVP; defer pgvector.** This is not an endorsement of the number as calibrated overall role relevance. Exact overlap remains useful as an advisory signal, but it must not become ranking, exclusion or a hiring/qualification judgment.
- **Methodology:** 36 original synthetic fixtures, no personal/production data or network/provider calls. Expected relevance bands and rationales were fixed before execution: NONE = 0, LOW = 1–34, MEDIUM = 35–69, HIGH = 70–100. Bands are diagnostic only, not UI changes. The challenge set is not a representative corpus or scientific ground truth; expectations were not tuned to improve agreement.
- **Quality:** 17/36 (47.2%) in the expected band; 5 overestimates and 14 underestimates. Severe errors (HIGH versus LOW/NONE) comprise 1 false high and 8 false lows. Both title-synonym cases and all 3 acronym-expansion cases fail. All 3 strict substring controls pass. Junior/principal scores 78 despite expected LOW; generic skills inflate accounting relevance. Missing channels, description discount, single-letter C exclusion, long-noise dilution and protective length bounds explain other failures.
- **Latency:** On local Windows Node 24.19.0, short-input pure scoring median wall times for 1/20/50/100 jobs were 0.034/0.356/2.354/1.483 ms; parent CPU medians were 0.024/0.282/0.665/1.095 ms. Nonmonotonic wall times reflect a noisy constrained host, not faster larger batches. Evidence preparation was about 0.011 ms; 20 jobs with 42,525-character descriptions took about 27.965 ms. Real helper/loader code with mocked transport and extracted text stayed around 0.4–1.6 ms median.
- **Extraction impact:** Five repeated real local synthetic-PDF runs per path each downloaded from an in-memory stream and spawned the unchanged contained parser. Discover/Search/Saved median totals were about 520/502/579 ms; nested parser medians about 517/501/577 ms. No reuse across requests; parsing dominates these measured paths. Previously recorded Vercel 684/629 ms smoke runs are parser-runtime evidence only. Actual auth/DB/Storage network/cold-start/rendering latency and production browsing impact are unmeasured.
- **Reasoning:** Synonym/acronym recall is a plausible embedding benefit, but it explains only 5 of 19 mismatches here. Embeddings do not automatically fix weighting, missing evidence, seniority or related-skill/domain confusion; no model uplift has been measured. Extraction persistence can avoid repeat parsing without vectors. Prioritize the demonstrated smaller problems before adding provider/model/versioning/backfill/schema/RLS complexity.
- **Privacy/architecture:** No scorer, UI, parser limits, cache, schema or dependencies changed. Personalized values remain transient and separate from shared `jobs.match_score`. Future extraction/evidence storage must be owner-scoped and keyed by immutable upload revision/content hash plus extractor/tokenizer version; hash-only reuse still requires a download. Treat tokens/text/vectors as sensitive derived data, invalidate on source/model change and delete on resume/account removal. No global user cache. Supabase pgvector remains compatible with the intended architecture in principle; actual extension/version/grants were not checked against a live project.
- **Artifacts:** [Complete methodology, fixture outcomes, timings, optimization tradeoffs and conditional pgvector design](../evaluation/keyword-match/README.md); [recorded results](../evaluation/keyword-match/observed.json). Run the offline harness with the documented network-denial preload. Neither embeddings nor a provider/model/dimension were chosen or implemented.
- **Exact next checkpoint:** **3D — keyword-score calibration and owner-scoped extraction-reuse design.** Review score meaning and missing-channel behavior, add held-out contextual synonym cases and compare a bounded deterministic baseline; design versioned extraction reuse. A later semantic experiment must demonstrate useful uplift without new severe false highs before provider selection or migrations.


#### Keyword Calibration and Extraction-Reuse Design (Checkpoint 3D)

- **Accepted scorer:** `keyword-overlap-v2`. Keep fixed 70/30 channel caps, title/description emphasis, deduplication and existing field limits. Add a bounded app-owned AI/ML/CRM/JS/TS alias list plus the exact software developer/engineer phrase. Numeric ML quantities and TS clearance/SCI are guarded; related technologies are not equated.
- **Explicit seniority:** authenticated server helper reads the owner's existing profile experience level; job input uses its already-loaded level. Structured values take precedence over narrowly recognized resume role statements. Apply `1 / (1 + positive rank gap)`; ambiguous levels/history and unsupported IC/management comparisons do not impose a penalty. No age/date inference.
- **Generic-skill discount:** communication, teamwork, leadership, problem solving and project management receive reduced profile credit; their component resume tokens receive 25% matched credit. No occupational relevance rules. Unknown synonyms, missing channels, sparse descriptions and generic-title effects remain limitations.
- **Evidence:** preserve the original 36 fixtures, 3C `observed.json`, and a runnable v1 snapshot. Agreement improves **17/36 → 25/36 (69.4%)**; 30 new frozen-rule holdouts improve **12/30 → 22/30 (73.3%)**. Severe false highs drop **1 → 0** in each set; severe false lows **8 → 3** and **8 → 2**. No new overestimates or severe errors. One disclosed holdout regression: Rust + teamwork **83/HIGH → 65/MEDIUM**. This is diagnostic evidence, not production accuracy or calibrated semantic relevance.
- **Missing evidence:** retain profile-only maximum 70 and resume-only maximum 30. Full available-channel reweighting creates negation-related severe false highs; the tested 85/50 alternative lowers agreement and adds overestimates.
- **UI:** replace current `Your match` wording with **Keyword match**, preserving conditional integer display and all browsing behavior. Scores stay derived only; `jobs.match_score` is untouched. No provider calls, embeddings, persistence or score-based sorting.
- **Reuse decision — design only:** prefer owner-scoped prepared keyword evidence (no resume prose), keyed by exact source identity/SHA-256 plus extractor, tokenizer and result versions. Specify ownership, timestamps/states, source replacement/account deletion, RLS, concurrent-miss leases and conditional publication. Upload-time hashing can avoid a separate identity download, but mutable Storage paths require an authoritative generation check or proven immutability. Current policies allow overwrite/delete/reinsert; a path alone is unsafe.
- **Access tradeoff:** browser and SSR JWT privileges are identical. Strict server-only evidence with the TypeScript scorer needs a private schema and minimally privileged backend-only non-owner/NOBYPASSRLS connection, verified-user transaction-local claims and no payload-returning public RPC. No service-role key is required; no role, credential, driver or schema is provisioned in 3D.
- **Performance:** v2 short-input 1/20/50/100-job wall medians were about 0.035/0.636/1.728/3.276 ms on the local constrained host; matching remains cheap relative to recorded ~500–580 ms local parser-backed requests. A validated reuse hit could remove repeated download/parsing, but auth/Storage/network/cache-DB latency remains unmeasured. The Vercel ~629/684 ms observations remain parser-runtime evidence only.
- **Full report:** [3D calibration results, limitations, alternatives, proposed schema and lifecycle](PHASE_3D_CALIBRATION_AND_REUSE.md); [separate 3D artifact](../evaluation/keyword-match/observed-3d.json). Parser bounds/security, migrations, dependencies and original baseline data are unchanged.
- **Exact next checkpoint:** **3E — implement owner-scoped, versioned resume keyword-evidence reuse.** First prove server-only RLS-safe access and Storage generation/deletion invalidation; then implement the reviewed private schema, prepared-evidence adapter, transactional lifecycle and cache-hit path. Keep reuse disabled for any source whose identity/lifecycle cannot be safely validated.


### AI Resume Tailoring

- User selects a saved job and clicks **Tailor Resume**
- Server action sends the user's resume PDF (as text) + the job description to the configured AI provider (OpenAI-compatible API via environment-variable-configured base URL)
- Returns a tailored professional summary (2–3 sentences) + suggested skills emphasis
- The tailored output is stored in `applications.ai_resume_tailoring` and displayed on the application detail page
- User can copy, edit, or discard the output

### AI Cover Letter Draft

- User selects a saved job and clicks **Draft Cover Letter**
- Server action sends: user's profile data + resume text + job description to AI provider
- Returns a first-draft cover letter (3–4 paragraphs)
- Stored in `applications.ai_cover_letter_draft`; user can edit before use

### AI Provider Configuration

- Provider base URL, API key (`AI_PROVIDER_KEY`), and model name (`AI_MODEL`) stored in `.env.local`; never exposed to the client
- Keys are named provider-neutrally (`AI_PROVIDER_KEY`, not `OPENAI_API_KEY`) so the provider can be swapped (OpenAI, Anthropic-compatible, self-hosted, etc.) without renaming environment variables or rewriting code
- Server-only module (`lib/ai.ts`) wraps all AI calls; no AI endpoints are callable directly from the client
- Prompt templates stored in `lib/ai-prompts.ts` for easy iteration
- **`lib/ai.ts` must be the single call site for all AI requests** — no AI calls anywhere else in the codebase
- **Data retention is provider-specific**: Some providers retain API input for training by default; others do not. The `lib/ai.ts` wrapper must implement the correct opt-out mechanism for whatever provider is configured. Consult the active provider's current API documentation and implement accordingly. Common patterns include request-body flags (e.g., OpenAI's `data_retention: 'off'`), header values (e.g., `X-Retain: false`), separate account-level data-governance settings, or — if the provider retains by default and offers no opt-out — the provider must be excluded from use. Never assume all providers share the same flag or mechanism; an assumption that breaks silently (a provider dropping the flag in a future API version) leaks PII silently.

---

## 12. Database Entities & Relationships

```
auth.users (managed by Supabase)
  └─ profiles (1:1)
       ├─ resumes (file in Storage)
       ├─ job_actions (1:N) → jobs
       │    └─ action: passed | saved
       └─ applications (1:N)
            ├─ application_communications (1:N)
            └─ jobs (N:1) — the job being applied to
                 └─ job_actions (derives user's current state)
```

### Entity Summary

| Table | Description |
|---|---|
| `profiles` | Extended user identity and preferences |
| `jobs` | All job listings. Each row has a `created_by_user_id` (`uuid`, nullable FK → `auth.users.id`) — non-null for user-imported/pasted jobs (visible only to that user), null for system/curated jobs (visible to all users). Also includes `source` (`enum`: `user_imported`, `user_pasted`, `csv_imported`, `curated`). |
| `job_actions` | User's disposition toward a specific job (passed / saved) |
| `applications` | A user formally applying to a job |
| `application_communications` | Email/log entries linked to an application |

### Key Indexes

- `jobs.title` / `jobs.description` → full-text search index (`tsvector`)
- `job_actions.user_id + job_id` → unique constraint (one action per user per job)
- `applications.user_id + job_id` → unique constraint (one application per user per job)
- `jobs.work_mode`, `jobs.job_type`, `jobs.experience_level` → B-tree for filtering

---

## 13. Supabase Auth, Storage & RLS

### Auth

- **Supabase Auth** handles email/password and OAuth providers
- `auth.users` is the source of truth for identity
- All database access goes through the `public` schema; the `auth` schema is managed by Supabase

### Row Level Security (RLS)

Every table has RLS enabled and policies scoped to `auth.uid()`. No user should be able to see another user's private data; system/curated content is explicitly marked.

```sql
-- profiles: user can read/write only their own row
CREATE POLICY "users own profile" ON profiles
  FOR ALL USING (auth.uid() = user_id);

-- jobs:
--  SELECT: user can see (a) curated jobs (created_by_user_id IS NULL)
--          AND (b) their own imported jobs (created_by_user_id = auth.uid()).
--          A user can NEVER see another user's imported jobs.
--  INSERT: user can insert jobs they import, setting themselves as owner
--  UPDATE/DELETE: only the importing user can edit/delete their own imports
CREATE POLICY "jobs visible to owner or curated" ON jobs
  FOR SELECT USING (
    created_by_user_id IS NULL
    OR created_by_user_id = auth.uid()
  );
CREATE POLICY "users insert own jobs" ON jobs
  FOR INSERT WITH CHECK (auth.uid() = created_by_user_id);
CREATE POLICY "users update own jobs" ON jobs
  FOR UPDATE USING (auth.uid() = created_by_user_id);
CREATE POLICY "users delete own jobs" ON jobs
  FOR DELETE USING (auth.uid() = created_by_user_id);

-- job_actions: user can only act on their own
CREATE POLICY "user actions" ON job_actions
  FOR ALL USING (auth.uid() = user_id);

-- applications: user owns their applications
CREATE POLICY "user applications" ON applications
  FOR ALL USING (auth.uid() = user_id);

-- application_communications: user owns theirs
CREATE POLICY "user communications" ON application_communications
  FOR ALL USING (auth.uid() = user_id);
```

### Storage

- Bucket: `resumes` (private)
- RLS policy: only the file owner (`user_id` matches the first path segment) can read/write their own files
- Signed URLs are generated **on-demand at render time** with a 15-minute TTL, for the authenticated owner only. No signed URL is stored in the database.

### Environment Variables (`.env.local`)

AI provider keys are named provider-neutrally to allow switching providers without code changes.

```env
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=

# AI provider — swap these to use any OpenAI-compatible provider
AI_PROVIDER_KEY=
AI_PROVIDER_BASE_URL=https://api.openai.com/v1
AI_MODEL=gpt-4o-mini
```

> **Data retention**: AI providers vary in how they handle input data for model training. Consult the active provider's documentation in `lib/ai.ts` and implement the correct opt-out mechanism. If no opt-out is available for the configured provider, that provider must not be used for PII-containing payloads (resume text, application data).

---

## 14. Frontend/Backend Architecture

### Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16 (App Router) |
| Language | TypeScript (strict) |
| Styling | Tailwind CSS v4 |
| Auth | Supabase Auth (client SDK + server helpers) |
| Database | Supabase PostgreSQL |
| File Storage | Supabase Storage |
| AI | OpenAI-compatible API (configurable provider) |
| Deployment | Vercel (recommended) |

### Rendering Strategy

- **Server Components (default)**: All data-fetching components are server components. The page component fetches data and renders the UI without sending JavaScript to the client.
- **Client Components** (`"use client"`): Used only for interactive elements — the card swipe UI, filter sidebar, kanban drag-and-drop, form submissions with `useActionState`.
- **Route Handlers** (`app/api/**/route.ts`): Used only for external integrations (webhook callbacks, third-party API proxies). All business logic goes through server actions.
- **Server Actions** (`lib/actions/*.ts`): Primary mutation endpoint. Handle form submissions, card actions, application updates, AI feature triggers.
- **`use cache`**: Applied to expensive, stable data fetches to reduce database load. **CRITICAL: all cached content must be keyed per-user.** A cached page that stores one user's data and serves it to another is a data-leak vulnerability. Always include `userId` in the cache key (e.g., `export const cache = { key: \`discover-\${userId}\` }`) or use `export const dynamic = 'force-dynamic'` for user-scoped server components that fetch user-specific data. Never cache user-specific data with a global cache key.
- **`proxy.ts`**: Handles auth-gated route redirects. Checks session cookie; if unauthenticated and not on a public route, redirects to `/auth/login`.

### Data Fetching Conventions

```ts
// Server component — direct DB call
import { createClient } from '@/lib/supabase/server'
export default async function SavedJobsPage() {
  const supabase = await createClient()
  const { data } = await supabase.from('saved_jobs_view').select('*')
  return <SavedJobsList jobs={data} />
}

// Client component — useActionState for mutations
"use client"
import { saveJobAction } from '@/lib/actions/jobs'
const [state, formAction] = useActionState(saveJobAction, null)
```

---

## 15. Recommended Folder Structure

```
job-platform/
├── app/
│   ├── (auth)/
│   │   ├── login/page.tsx
│   │   ├── signup/page.tsx
│   │   └── layout.tsx          # minimal layout, no auth header
│   ├── (app)/                  # authenticated shell group
│   │   ├── layout.tsx          # auth check, main nav
│   │   ├── dashboard/page.tsx
│   │   ├── discover/page.tsx   # job card feed
│   │   ├── search/page.tsx
│   │   ├── saved/page.tsx
│   │   ├── skipped/page.tsx
│   │   ├── applications/
│   │   │   ├── page.tsx       # kanban dashboard
│   │   │   └── [id]/page.tsx  # application detail + comms log
│   │   ├── jobs/
│   │   │   ├── new/page.tsx   # manual job add
│   │   │   └── import/page.tsx
│   │   └── profile/
│   │       ├── page.tsx       # edit profile
│   │       └── resume/page.tsx
│   ├── api/                   # route handlers (external integrations only — never for scraping)
│   │   └── webhooks/
│   │       └── billing/route.ts   # (V1.5) payment-provider webhooks, when subscriptions ship
│   ├── layout.tsx             # root layout (fonts, globals)
│   ├── globals.css
│   └── page.tsx              # landing / marketing (public)
├── components/
│   ├── ui/                    # design-system primitives (Button, Input, Card…)
│   ├── job/                   # JobCard, JobList, JobFilters, SwipeCard
│   ├── application/          # ApplicationCard, ApplicationKanban, StatusBadge
│   ├── profile/              # ProfileForm, ResumeUploader
│   ├── ai/                   # MatchScoreBadge, CoverLetterPreview, TailoredResumePreview
│   └── layout/               # NavBar, Sidebar, Footer
├── lib/
│   ├── actions/              # all server actions
│   │   ├── auth.ts
│   │   ├── jobs.ts
│   │   ├── applications.ts
│   │   ├── ai.ts
│   │   └── profile.ts
│   ├── supabase/
│   │   ├── client.ts         # browser client
│   │   ├── server.ts         # server-side client (for server components + route handlers)
│   │   └── middleware.ts     # (if needed for complex auth logic)
│   ├── ai.ts                 # AI provider wrapper (OpenAI-compatible)
│   ├── ai-prompts.ts         # prompt templates
│   ├── db/
│   │   ├── schema.sql        # full DB schema with RLS policies
│   │   └── seed.sql          # sample data for local dev
│   └── types.ts              # shared TypeScript types
├── hooks/                     # custom React hooks (useJobs, useApplications, etc.)
├── proxy.ts                   # Next.js 16 Proxy (auth redirects)
├── .env.local
├── .env.example
├── next.config.ts
├── tailwind.config.ts         # if needed for v4; otherwise CSS-based config
└── tsconfig.json
```

### Key Conventions

- Route groups `(auth)` and `(app)` use `layout.tsx` files for scoped layouts
- Server actions live in `lib/actions/` and are imported by client components
- Supabase clients are split: `client.ts` for browser (with SSR-safe session handling), `server.ts` for server components and route handlers
- `lib/types.ts` defines all shared TypeScript interfaces; no `any`

---

## 16. Testing

### Philosophy

Test user-facing behaviors, not implementation details. Prefer integration tests over unit tests for data-layer logic.

### Test Strategy

| Layer | Tool | What to Test |
|---|---|---|
| **Unit** | Vitest | Pure functions (AI prompt builders, salary parsing, date helpers) |
| **Integration** | Vitest + Supabase local | Server actions, RLS policies, DB constraints |
| **E2E** | Playwright | Full user flows: signup → discover → save → apply |

### Required Test Flows (E2E)

1. **Signup + onboarding**: user creates account → completes onboarding → sees discover feed
2. **Job card flow**: user sees card → passes → sees next card → saves → goes to saved list
3. **Application lifecycle**: user saves job → applies → updates status → adds communication log
4. **CSV import**: user imports CSV → jobs appear in their list → saved job count increases
5. **AI features**: user clicks "Tailor Resume" → sees AI output (mocked API in tests)

### Mocking

- AI calls mocked in all test environments via `AI_MOCK=true` env var
- Supabase calls use `@supabase/supabase-js` testing utilities + Supabase local

---

## 17. Deployment

### Recommended Platform

**Vercel** — zero-config Next.js deployment, built-in preview environments, env var management.

### Checklist Before Production

1. Enable RLS on all tables in the Supabase production project
2. Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` in Vercel env vars
3. Set AI provider credentials in Vercel env vars (never exposed to client)
4. Configure Supabase Auth Site URL and Redirect URLs for the production domain
5. Enable email confirmation in Supabase Auth if desired
6. Set up Supabase database migrations (use Supabase CLI `supabase db push`)
7. Run E2E test suite against the preview deployment before merging to production
8. Set up a Supabase managed backup policy

### Database Migrations

- Use `supabase/migration/` folder with timestamped SQL files
- Supabase CLI (`supabase db push`) applies pending migrations

---

## 18. Future: Subscriptions & Credits

### Concept

A credit-based system for AI features. Core job discovery, application tracking, and search remain free. AI-powered features consume credits.

### Credit Packs (example)

| Pack | Credits | Price |
|---|---|---|
| Starter | 20 | Free (default) |
| Pro | 200 | $9/mo |
| Power | 1000 | $29/mo |

### Credit Tracking

- `user_credits` table: `user_id`, `balance`, `last_replenished_at`
- Server action `useCreditsAction(amount: number)` deducts credits atomically; returns error if insufficient
- Credits replenish monthly on the billing cycle date

### Feature Credit Costs

| Feature | Credits |
|---|---|
| AI Resume Tailoring | 5 per job |
| AI Cover Letter Draft | 5 per job |
| AI Job-Match Score (batch) | 1 per job |

---

## 19. Admin / Operations

### Admin Dashboard (`/admin`)

Accessed via `app/(admin)/` routes protected by a server-side authorization check against the `user_roles` table.

> **Authorization source of truth**: Roles come exclusively from the server-controlled `user_roles` table (`user_id`, `role`, `updated_at`), NOT from JWT claims or client-side cookies. Before any admin action runs, the server action must:
> 1. Read the current session from `auth.uid()`.
> 2. Query `SELECT role FROM user_roles WHERE user_id = auth.uid()`.
> 3. Verify `role = 'admin'`.
> 4. Only then proceed — and only through the isolated service-role module.
> Never rely on `auth.jwt` claims for authorization; JWT claims can be stale, tampered with, or cached incorrectly.

### Capabilities

| Feature | Description |
|---|---|
| **User Overview** | Total users, signups this week, DAU (approximated via auth log) |
| **Job Quality** | Count of user-imported jobs, duplicate detection rate |
| **Application Stats** | Total applications, conversion rates between statuses |
| **AI Usage** | Total AI calls made, average match score across users |
| **Flagged Content** | Jobs flagged by users as spam/invalid |

### Implementation

- Admin routes live under `app/(admin)/` with an additional server-side role-check server action
- **Role check (server-controlled)**: Every admin server action starts by reading `user_roles` via the standard (non-service-role) Supabase client, scoped by `auth.uid()`. If `role = 'admin'` is not returned, the action returns 403. This check runs before any service-role or admin-only logic.
- **Service-role isolation**: The `SUPABASE_SERVICE_ROLE_KEY` is used ONLY inside `lib/supabase/service-role.ts` — a dedicated, single-purpose module. This module must NOT be imported by any non-admin server action or server component. It is restricted to admin-only server actions and only callable after the `user_roles` role check above passes. Any service-role client used outside this module is a critical security violation.
- All admin queries use the isolated service-role module; RLS is bypassed only after the role verification passes
- No admin UI built in V1

### `user_roles` Schema (Required)

| Field | Type | Notes |
|---|---|---|
| `user_id` | `uuid` | PK; FK → `auth.users.id` |
| `role` | `text` | Enum value: `admin`, `user` (default) — future: `support`, `moderator` |
| `granted_by` | `uuid` | FK → `auth.users.id` (the admin who granted the role) |
| `granted_at` | `timestamptz` | |
| `updated_at` | `timestamptz` | |

- RLS policies (exact):
  - SELECT for the owning user: `FOR SELECT USING (auth.uid() = user_id)` — allows the server authorization check (`SELECT role FROM user_roles WHERE user_id = auth.uid()`) to work with the standard (non-service-role) Supabase client.
  - SELECT for non-owning users: `FOR SELECT USING (false)` — blocked.
  - INSERT / UPDATE / DELETE: `FOR INSERT/UPDATE/DELETE WITH CHECK (false)` or restricted to `service_role` — users can never create, modify, or delete roles. Only trusted admin/service-role operations (direct SQL or dedicated admin tool) change roles.
- Role grants are administrative: they happen via direct SQL (or a dedicated admin tool) — never through self-service user flows.

---

## 20. Phased Development Roadmap

### Phase 0 — Foundation
- [ ] Supabase project setup (database schema, RLS, storage bucket)
- [ ] Auth integration (login, signup, session management)
- [ ] `proxy.ts` auth guard
- [ ] Shared types and Supabase client modules

### Phase 1 — Core Loop (MVP)
- [ ] Profile creation + onboaring screens
- [ ] Resume upload to Supabase Storage
- [ ] Manual job entry (`/jobs/new`)
- [ ] Job discovery card feed (Pass / Save)
- [ ] Saved jobs list (`/saved`)
- [ ] Skipped jobs list (`/skipped`)
- [ ] Application recording (`/applications`)
- [ ] Basic search + filters

### Phase 2 — Data & Import
- [ ] User-pasted job import (`/jobs/import` — no scraping, provider-neutral)
- [ ] CSV bulk import
- [ ] Advanced filters
- [ ] Application status kanban dashboard
- [ ] Communication log

### Phase 3 — AI Features
- [ ] AI match score (pgvector or keyword fallback)
- [ ] AI resume tailoring
- [ ] AI cover letter draft
- [ ] AI prompts refinement + model selection env var

#### Resume Extraction Checkpoint 2B-3B

**STATUS: PASSED**

- **Vercel runtime:** Node.js major 24; production PDF parser subprocess spawned via `process.execPath`, fd3 result protocol worked, and the child completed and closed normally. `parser-process.mjs`, `parser-protocol.mjs`, `pdf-extraction.mjs`, and `pdfjs-dist` `pdf.mjs` resolved; `pdf.worker.mjs` fake-worker resolution worked.
- **Extraction and measurements:** Fixed synthetic embedded-text PDF extracted exact expected text; fixed synthetic image-only PDF returned empty text. Two successful authorized Preview runs took about 684 ms and 629 ms total; parent RSS deltas were approximately +2.18 MB and +0.84 MB, respectively. Child RSS was unavailable.
- **Validation limits:** A deliberately forced deployed timeout/hang was not tested; hostile-child local tests remain timeout/termination evidence. Parser deadline remains 5000 ms; the production parser required no changes.
- **Cleanup:** All temporary smoke route/test/proxy exceptions and the temporary Preview smoke secret were removed. Clean Preview and Production deployments were verified: removed smoke endpoint returns ordinary Next.js 404, `/login` returns 200, and unauthenticated `/profile` redirects 307 to `/login`. Final working tree after cleanup matched the pre-smoke checkpoint.
- **Final post-cleanup checks:** Full suite 431 passed; packaging 12/12 passed; lint 0 errors, 8 pre-existing warnings; production build passed.

### Phase 4 — Polish
- [ ] Profile completeness indicator
- [ ] Onboarding refinement based on user feedback
- [ ] Email notification stubs (toasts only in V1)
- [ ] Responsive mobile layout pass
- [ ] Playwright E2E test suite

### Phase 5 — Scale
- [ ] Job-board API integrations (LinkedIn, Indeed — via official APIs)
- [ ] Subscription / credit system
- [ ] Admin dashboard
- [ ] Email digest (AI job alert summary)
- [ ] Interview prep notes

---

## Appendix: Next.js 16 Notes for This Project

This project uses **Next.js 16** with the following notable conventions (see `node_modules/next/dist/docs/`):

- **Proxy (formerly Middleware)**: Auth guards and route redirects use `proxy.ts` at the project root, not `middleware.ts`. Matchers and `NextResponse` API remain the same.
- **`use cache`**: For expensive, stable fetches (discovery feed, saved jobs list), prefer `export const cache = 'auto'` or the `use cache` directive over manual `fetch` deduplication.
- **Route Handlers**: Business logic stays in Server Actions. Route handlers (`app/api/*/route.ts`) are reserved for external webhooks and third-party API proxies only.
- **Server Components**: The default. Use `"use client"` only on components that need browser APIs, event listeners, or `useActionState`.
- **React 19 + Server Actions**: `useActionState` (imported from `react`) handles form submission state. Server actions are defined in `lib/actions/` and imported directly into client components.
- **Partial Prerendering (PPR)**: This version supports PPR. Long-loading AI features should use `Suspense` boundaries so the page shell renders immediately while AI data streams in.
