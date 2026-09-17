-- ============================================================
-- Phase 2: Job persistence tables
-- ============================================================
-- All tables use UUID primary keys and timestamptz timestamps.
-- RLS is enabled on every user-sensitive table and scoped to
-- auth.uid(). Ownership is derived exclusively from verified
-- auth claims — never from browser-supplied values.
-- ============================================================

-- ============================================================
-- 1. JOBS
-- ============================================================
-- A job is either:
--   (a) curated/system  → created_by_user_id IS NULL, visible to all
--   (b) user-imported    → created_by_user_id = auth.uid(), visible only to that user
-- The `source` column distinguishes the origin and must NOT be
-- changed by a normal user — only the importing user may create
-- a job; no user can turn an imported job into a public one.
-- ============================================================

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  company text not null,
  description text not null default '',
  location text not null default '',
  salary_min integer check (salary_min >= 0) null,
  salary_max integer check (salary_max >= 0) null,
  job_type text null,
  experience_level text null,
  work_mode text null,
  source text not null default 'curated',
  source_url text null,
  created_by_user_id uuid null references auth.users(id) on delete cascade,
  match_score integer null check (match_score >= 0 and match_score <= 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- A user-imported job must have an owner; curated jobs must not
  constraint jobs_source_check check (
    (source = 'curated' and created_by_user_id is null)
    or (source in ('user_imported', 'user_pasted', 'csv_imported') and created_by_user_id is not null)
  ),
  -- salary_max cannot be less than salary_min when both are present
  constraint jobs_salary_range_check check (
    salary_max is null
    or salary_min is null
    or salary_max >= salary_min
  )
);

-- Enable RLS
alter table public.jobs enable row level security;

-- Explicit privileges
revoke all on public.jobs from anon;
grant select, insert, update, delete on public.jobs to authenticated;

-- RLS: users can read curated jobs (no owner) plus their own imports
create policy "jobs visible to owner or curated"
  on public.jobs
  for select
  to authenticated
  using (
    created_by_user_id is null
    or created_by_user_id = (select auth.uid())
  );

-- Only authenticated users may insert (as the owner of an import)
create policy "users insert own jobs"
  on public.jobs
  for insert
  to authenticated
  with check (
    (select auth.uid()) = created_by_user_id
  );

-- Only the importing user may update their own job
create policy "users update own jobs"
  on public.jobs
  for update
  to authenticated
  using (
    (select auth.uid()) = created_by_user_id
  )
  with check (
    (select auth.uid()) = created_by_user_id
  );

-- Only the importing user may delete their own job
create policy "users delete own jobs"
  on public.jobs
  for delete
  to authenticated
  using (
    (select auth.uid()) = created_by_user_id
  );

-- Indexes for filtering used by Discover/Search
create index idx_jobs_job_type on public.jobs (job_type);
create index idx_jobs_experience_level on public.jobs (experience_level);
create index idx_jobs_work_mode on public.jobs (work_mode);
create index idx_jobs_created_by_user_id on public.jobs (created_by_user_id);
create index idx_jobs_source on public.jobs (source);

-- ============================================================
-- 2. JOB_ACTIONS
-- ============================================================
-- Per-user disposition toward a job: 'saved' or 'passed'.
-- Mutually exclusive: one row per (user_id, job_id) via unique
-- constraint. Saving a job when already passed (or vice versa)
-- replaces the existing action.
-- A user may only create/update a job_action for a job that is
-- either curated (created_by_user_id IS NULL) or owned by them.
-- ============================================================

create table public.job_actions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  action text not null check (action in ('saved', 'passed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- One action per user per job
  constraint job_actions_unique_per_user_job unique (user_id, job_id)
);

-- Enable RLS
alter table public.job_actions enable row level security;

-- Explicit privileges
revoke all on public.job_actions from anon;
grant select, insert, update, delete on public.job_actions to authenticated;

-- RLS: users own only their own actions; referenced job must be visible.
-- INSERT/UPDATE enforce both ownership and that the job is either
-- curated (no owner) or owned by auth.uid()
create policy "user owns job action"
  on public.job_actions
  for all
  to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.jobs j
      where j.id = job_actions.job_id
        and (j.created_by_user_id is null or j.created_by_user_id = (select auth.uid()))
    )
  )
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.jobs j
      where j.id = job_actions.job_id
        and (j.created_by_user_id is null or j.created_by_user_id = (select auth.uid()))
    )
  );

-- Indexes for Saved/Skipped pages and discover feed lookups
create index idx_job_actions_user_id on public.job_actions (user_id);
create index idx_job_actions_job_id on public.job_actions (job_id);
create index idx_job_actions_action on public.job_actions (action);
create index idx_job_actions_user_action on public.job_actions (user_id, action);

-- ============================================================
-- 3. APPLICATIONS
-- ============================================================
-- Application records belong to the authenticated user and
-- reference a job. The job_id is nullable to support manual
-- entries that aren't tied to a specific job listing.
--
-- Statuses (per PROJECT_BLUEPRINT.md §9):
--   wishlist, applied, interview, offer, hired,
--   rejected, no_response, withdrawn
--
-- applied_at is nullable because a wishlist/manual entry may
-- not yet have an applied date.
-- ============================================================

create table public.applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  job_id uuid null references public.jobs(id) on delete set null,
  applied_at date null,
  status text not null check (status in (
    'wishlist', 'applied', 'interview', 'offer', 'hired',
    'rejected', 'no_response', 'withdrawn'
  )),
  notes text null,
  external_apply_url text null,
  ai_resume_tailoring text null,
  ai_cover_letter_draft text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- One application per user per job
  constraint applications_unique_per_user_job unique (user_id, job_id)
);

-- Enable RLS
alter table public.applications enable row level security;

-- Explicit privileges
revoke all on public.applications from anon;
grant select, insert, update, delete on public.applications to authenticated;

-- RLS: users own only their own applications; if job_id present,
-- the job must be visible to the user
create policy "user owns application"
  on public.applications
  for all
  to authenticated
  using (
    (select auth.uid()) = user_id
    and (job_id is null
         or exists (
           select 1 from public.jobs j
           where j.id = applications.job_id
             and (j.created_by_user_id is null or j.created_by_user_id = (select auth.uid()))
         ))
  )
  with check (
    (select auth.uid()) = user_id
    and (job_id is null
         or exists (
           select 1 from public.jobs j
           where j.id = applications.job_id
             and (j.created_by_user_id is null or j.created_by_user_id = (select auth.uid()))
         ))
  );

-- Indexes for the Applications kanban dashboard
create index idx_applications_user_id on public.applications (user_id);
create index idx_applications_job_id on public.applications (job_id);
create index idx_applications_status on public.applications (status);
create index idx_applications_user_status on public.applications (user_id, status);
create index idx_applications_applied_at on public.applications (applied_at desc);

-- ============================================================
-- 4. APPLICATION_COMMUNICATIONS
-- ============================================================
-- Email/log entries linked to an application. Users log emails
-- they sent or received related to an application.
-- A communication must reference an application owned by the user.
-- ============================================================

create table public.application_communications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  application_id uuid not null references public.applications(id) on delete cascade,
  direction text not null check (direction in ('inbound', 'outbound')),
  subject text null,
  content_snippet text null,
  communication_date date null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Enable RLS
alter table public.application_communications enable row level security;

-- Explicit privileges
revoke all on public.application_communications from anon;
grant select, insert, update, delete on public.application_communications to authenticated;

-- RLS: users own only their own communications; referenced
-- application must also be owned by the user
create policy "user owns communication"
  on public.application_communications
  for all
  to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.applications a
      where a.id = application_communications.application_id
        and a.user_id = (select auth.uid())
    )
  )
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.applications a
      where a.id = application_communications.application_id
        and a.user_id = (select auth.uid())
    )
  );

-- Indexes for communication log per application
create index idx_appcomms_application_id on public.application_communications (application_id);
create index idx_appcomms_user_id on public.application_communications (user_id);
create index idx_appcomms_direction on public.application_communications (direction);

-- ============================================================
-- 5. Helper: updated_at trigger
-- ============================================================
-- Automatically bumps updated_at on every row update for the
-- tables that have an updated_at column.
-- ============================================================

create or replace function public.trigger_set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql volatile;

create trigger jobs_updated_at
  before update on public.jobs
  for each row
  execute function public.trigger_set_updated_at();

create trigger job_actions_updated_at
  before update on public.job_actions
  for each row
  execute function public.trigger_set_updated_at();

create trigger applications_updated_at
  before update on public.applications
  for each row
  execute function public.trigger_set_updated_at();

create trigger application_communications_updated_at
  before update on public.application_communications
  for each row
  execute function public.trigger_set_updated_at();