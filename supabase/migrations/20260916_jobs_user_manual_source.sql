alter table public.jobs
  drop constraint jobs_source_check,
  add constraint jobs_source_check check (
    (source = 'curated' and created_by_user_id is null)
    or (source in ('user_manual', 'user_imported', 'user_pasted', 'csv_imported') and created_by_user_id is not null)
  );
