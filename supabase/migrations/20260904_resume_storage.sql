-- private resumes bucket — one folder per authenticated user
-- Object path convention: {authenticated-user-id}/{filename}
-- No anon access; authenticated users may touch only their own folder/files.

-- Create the private bucket with size + MIME limits enforced by Supabase.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'resumes',
  'resumes',
  false,
  10485760, -- 10 MB
  array[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
);

-- SELECT: authenticated users may read only files whose first path segment is their own uid
create policy "authenticated users select own resume"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'resumes'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- INSERT: authenticated users may upload only into their own user-id folder
create policy "authenticated users insert own resume"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'resumes'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- UPDATE: authenticated users may update only their own files and only within their own folder
create policy "authenticated users update own resume"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'resumes'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'resumes'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- DELETE: authenticated users may delete only their own files
create policy "authenticated users delete own resume"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'resumes'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
