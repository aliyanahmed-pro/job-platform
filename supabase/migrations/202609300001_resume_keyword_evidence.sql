-- Reviewed permanent resume keyword evidence schema.
-- Apply only through a separately authorized migration step.
-- Prerequisites: existing resume_evidence_backend is NOINHERIT/NOBYPASSRLS,
-- not table/function owner and has no membership in privileged roles.
-- Run future approved migration as postgres (definer owner); no roles created here.
begin;
create schema if not exists resume_private;

create function resume_private.valid_keyword_evidence(p jsonb)
returns boolean language plpgsql immutable set search_path = pg_catalog as $$
declare t jsonb; n integer; total integer := 0;
begin
  if p is null or jsonb_typeof(p) <> 'object'
    or not (p ?& array['tokens','level']) or (p - 'tokens' - 'level') <> '{}'::jsonb
    or jsonb_typeof(p->'tokens') <> 'array' then return false; end if;
  n := jsonb_array_length(p->'tokens');
  if n > 10000 then return false; end if;
  for t in select value from jsonb_array_elements(p->'tokens') loop
    if jsonb_typeof(t) <> 'string' or (t #>> '{}') !~ '^[^[:space:][:cntrl:]]{2,100}$' then return false; end if;
    total := total + length(t #>> '{}');
  end loop;
  if total > 30000 then return false; end if;
  if p->'level' <> 'null'::jsonb then
    if jsonb_typeof(p->'level') <> 'object'
      or not ((p->'level') ?& array['rank','track'])
      or (p->'level' - 'rank' - 'track') <> '{}'::jsonb
      or p->'level'->'rank' not in ('0','1','2','3','4')
      or p->'level'->>'track' not in ('individual','management') then return false; end if;
  end if;
  return true;
end $$;
revoke all on function resume_private.valid_keyword_evidence(jsonb) from public, anon, authenticated;

create table resume_private.resume_keyword_evidence (
  user_id uuid not null references public.profiles(id) on delete cascade,
  source_key text not null default 'primary_resume' check (source_key = 'primary_resume'),
  source_revision uuid not null default gen_random_uuid(),
  bucket text not null check (bucket = 'resumes'),
  storage_path text not null check (length(storage_path) <= 512 and split_part(storage_path, '/', 1) = user_id::text),
  storage_object_id text not null check (length(storage_object_id) between 1 and 256),
  storage_version_id text not null check (length(storage_version_id) between 1 and 256),
  storage_etag text check (storage_etag is null or length(storage_etag) between 1 and 256),
  content_sha256 text check (content_sha256 ~ '^sha256:[0-9a-f]{64}$'),
  content_size integer not null check (content_size between 1 and 10485760),
  extractor_version text not null check (length(extractor_version) between 1 and 100),
  normalizer_version text not null check (length(normalizer_version) between 1 and 100),
  scorer_version text not null check (length(scorer_version) between 1 and 100),
  evidence_version text not null check (length(evidence_version) between 1 and 100),
  state text not null check (state in ('extracting','ready','failed')),
  fencing_token bigint not null check (fencing_token > 0),
  lease_until timestamptz,
  evidence jsonb check (evidence is null or resume_private.valid_keyword_evidence(evidence)),
  failure_code text check (failure_code = 'extraction_unavailable'),
  retry_after timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, source_key),
  unique (source_revision),
  check (
    (state = 'extracting' and lease_until is not null and evidence is null and failure_code is null and retry_after is null)
    or (state = 'ready' and lease_until is null and content_sha256 is not null and evidence is not null and failure_code is null and retry_after is null)
    or (state = 'failed' and lease_until is null and evidence is null and content_sha256 is null and failure_code is not null and retry_after is not null)
  )
);
alter table resume_private.resume_keyword_evidence enable row level security;
alter table resume_private.resume_keyword_evidence force row level security;
revoke all on resume_private.resume_keyword_evidence from public, anon, authenticated;
create policy evidence_owner on resume_private.resume_keyword_evidence
for all to resume_evidence_backend
using (user_id = nullif(current_setting('request.app_user_id', true), '')::uuid)
with check (user_id = nullif(current_setting('request.app_user_id', true), '')::uuid);
grant usage on schema resume_private to resume_evidence_backend;
grant select, insert, update, delete on resume_private.resume_keyword_evidence to resume_evidence_backend;
grant execute on function resume_private.valid_keyword_evidence(jsonb) to resume_evidence_backend;

-- The only profile access bridge: locks/rechecks exactly the GUC owner.
-- No user_id parameter; no profile data returned; NOWAIT bounds contention.
-- postgres ownership is intentional for the narrow privilege bridge.
create function resume_private.evidence_lock_profile(p_path text)
returns boolean language plpgsql security definer set search_path = pg_catalog as $$
declare selected text; owner_id uuid := nullif(current_setting('request.app_user_id', true), '')::uuid;
begin
  if owner_id is null then return false; end if;
  select resume_storage_path into selected from public.profiles where id = owner_id for update nowait;
  return found and selected is not null and selected = p_path;
end $$;
alter function resume_private.evidence_lock_profile(text) owner to postgres;
revoke all on function resume_private.evidence_lock_profile(text) from public, anon, authenticated;
grant execute on function resume_private.evidence_lock_profile(text) to resume_evidence_backend;

create function resume_private.invalidate_resume_evidence()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
begin
  if old.resume_storage_path is distinct from new.resume_storage_path then
    delete from resume_private.resume_keyword_evidence where user_id = old.id;
  end if;
  return new;
end $$;
alter function resume_private.invalidate_resume_evidence() owner to postgres;
revoke all on function resume_private.invalidate_resume_evidence() from public, anon, authenticated, resume_evidence_backend;
create trigger invalidate_resume_evidence
after update of resume_storage_path on public.profiles
for each row execute function resume_private.invalidate_resume_evidence();

-- Invoker function: table access remains constrained by backend GUC RLS.
-- Lock order is always profile first, evidence second, including trigger/cascade.
create function resume_private.evidence_access(p_action text, p_expected jsonb, p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path = pg_catalog as $$
declare
  owner_id uuid := nullif(current_setting('request.app_user_id', true), '')::uuid;
  r resume_private.resume_keyword_evidence%rowtype;
  matches boolean;
  affected integer;
  validated_storage_path text;
begin
  if owner_id is null or resume_private.evidence_lock_profile(p_expected->>'profile_path') is not true then
    if p_action in ('claim','read') then return null; else return '0'::jsonb; end if;
  end if;
  -- Derive identity only from the profile reference just verified under lock.
  -- Legacy bare filenames resolve within the verified owner's folder.
  validated_storage_path := case
    when strpos(p_expected->>'profile_path', '/') = 0
      then owner_id::text || '/' || (p_expected->>'profile_path')
    else p_expected->>'profile_path'
  end;
  if (p_expected->>'storage_path') is distinct from validated_storage_path then
    raise exception 'Evidence source path mismatch';
  end if;
  select * into r from resume_private.resume_keyword_evidence
    where user_id = owner_id and source_key = 'primary_resume' for update nowait;
  matches := found and to_jsonb(r) @> (p_expected - 'profile_path');
  if p_action = 'read' then
    if not matches or r.state <> 'ready' then return null; end if;
    return to_jsonb(r) || jsonb_build_object('fencing_token', r.fencing_token::text);
  elsif p_action = 'claim' then
    if matches then
      if r.state = 'ready' then
        return to_jsonb(r) || jsonb_build_object('fencing_token', r.fencing_token::text);
      end if;
      if (r.state = 'extracting' and r.lease_until > clock_timestamp())
        or (r.state = 'failed' and r.retry_after > clock_timestamp()) then return null; end if;
      update resume_private.resume_keyword_evidence set
        state = 'extracting', fencing_token = fencing_token + 1,
        lease_until = clock_timestamp() + interval '60 seconds',
        content_sha256 = null, evidence = null, failure_code = null, retry_after = null,
        updated_at = clock_timestamp()
      where user_id = owner_id and source_key = 'primary_resume' returning * into r;
    else
      -- Source/processing rebinding is registration, never publication.
      -- A fresh random UUID prevents A -> B -> A from reviving the old worker.
      delete from resume_private.resume_keyword_evidence where user_id = owner_id and source_key = 'primary_resume';
      insert into resume_private.resume_keyword_evidence (
        user_id, bucket, storage_path, storage_object_id, storage_version_id, storage_etag,
        content_size, extractor_version, normalizer_version, scorer_version, evidence_version,
        state, fencing_token, lease_until
      ) values (
        owner_id, p_expected->>'bucket', validated_storage_path,
        p_expected->>'storage_object_id', p_expected->>'storage_version_id', p_expected->>'storage_etag',
        (p_expected->>'content_size')::integer, p_expected->>'extractor_version',
        p_expected->>'normalizer_version', p_expected->>'scorer_version', p_expected->>'evidence_version',
        'extracting', 1, clock_timestamp() + interval '60 seconds'
      ) returning * into r;
    end if;
    return to_jsonb(r) || jsonb_build_object('fencing_token', r.fencing_token::text);
  end if;
  if not matches then return '0'::jsonb; end if;

  if p_action = 'bind' then
    update resume_private.resume_keyword_evidence set
      content_sha256 = p_payload->>'content_sha256', updated_at = clock_timestamp()
    where user_id = owner_id and source_key = 'primary_resume'
      and source_revision = (p_payload->>'source_revision')::uuid
      and fencing_token = (p_payload->>'fencing_token')::bigint
      and state = 'extracting' and lease_until > clock_timestamp()
      and content_sha256 is null;
  elsif p_action = 'publish' then
    -- Publication MUST remain UPDATE only. Never INSERT / ON CONFLICT.
    update resume_private.resume_keyword_evidence set state = 'ready',
      evidence = p_payload->'evidence', lease_until = null, updated_at = clock_timestamp()
    where user_id = owner_id and source_key = 'primary_resume'
      and source_revision = (p_payload->>'source_revision')::uuid
      and fencing_token = (p_payload->>'fencing_token')::bigint
      and state = 'extracting' and lease_until > clock_timestamp()
      and content_sha256 = p_payload->>'content_sha256'
      and to_jsonb(resume_keyword_evidence) @> (p_expected - 'profile_path');
  elsif p_action = 'fail' then
    update resume_private.resume_keyword_evidence set state = 'failed',
      content_sha256 = null, evidence = null, lease_until = null,
      failure_code = 'extraction_unavailable', retry_after = clock_timestamp() + interval '30 seconds',
      updated_at = clock_timestamp()
    where user_id = owner_id and source_key = 'primary_resume'
      and source_revision = (p_payload->>'source_revision')::uuid
      and fencing_token = (p_payload->>'fencing_token')::bigint
      and state = 'extracting' and lease_until > clock_timestamp();
  else
    raise exception 'Invalid evidence operation';
  end if;
  get diagnostics affected = row_count;
  if affected > 1 then raise exception 'Evidence invariant'; end if;
  return to_jsonb(affected);
end $$;
revoke all on function resume_private.evidence_access(text,jsonb,jsonb) from public, anon, authenticated;
grant execute on function resume_private.evidence_access(text,jsonb,jsonb) to resume_evidence_backend;
-- No profile grants, role/password changes, Storage changes or service credentials.
commit;
