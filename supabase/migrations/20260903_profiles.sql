-- profiles table — one row per authenticated user
-- Profile rows are created via upsert in application logic (no auth trigger).

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  headline text,
  location text,
  bio text,
  resume_storage_path text,
  preferred_job_types text[] default '{}',
  preferred_locations text[] default '{}',
  experience_level text check (experience_level in ('entry', 'mid', 'senior', 'lead')),
  desired_salary_min integer check (desired_salary_min >= 0),
  desired_salary_max integer check (desired_salary_max >= 0),
  job_preferences_keywords text[] default '{}',
  profile_completeness integer default 0 check (profile_completeness >= 0 and profile_completeness <= 100),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- enable RLS
alter table public.profiles enable row level security;

-- revoke all anon access
revoke all on public.profiles from anon;

-- grant only SELECT, INSERT, UPDATE to authenticated (no DELETE)
grant select, insert, update on public.profiles to authenticated;

-- SELECT: authenticated users may read only their own row
create policy "authenticated users select own profile"
  on public.profiles
  for select
  to authenticated
  using ((select auth.uid()) = id);

-- INSERT: authenticated users may insert only where id = auth.uid()
create policy "authenticated users insert own profile"
  on public.profiles
  for insert
  to authenticated
  with check ((select auth.uid()) = id);

-- UPDATE: authenticated users may update only their own row and may not change ownership
create policy "authenticated users update own profile"
  on public.profiles
  for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- CHECK: desired_salary_max cannot be less than desired_salary_min when both are present
alter table public.profiles
  add constraint desired_salary_max_not_less_than_min
  check (desired_salary_max is null or desired_salary_min is null or desired_salary_max >= desired_salary_min);
