-- Add resume_original_filename to profiles for displaying the user-facing filename
alter table public.profiles
  add column resume_original_filename text null;
