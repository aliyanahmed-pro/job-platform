-- Actual source/employer posting date, distinct from row creation/import time.
-- No backfill: existing jobs have an unknown posting date.
alter table public.jobs
  add column if not exists posted_at timestamptz null;

create index if not exists idx_jobs_posted_at_desc
  on public.jobs (posted_at desc)
  where posted_at is not null;
