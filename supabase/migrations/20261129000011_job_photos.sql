-- Step 3 Part C: job photos (spec: docs/specs/step3-job-cards.md §6).
-- Private bucket; files live at <garage id>/<job id>/<photo id>.jpg (see packages/core/src/photos.ts).
-- Staff of that garage can upload, view (short-lived signed links) and delete; nobody else.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('job-photos', 'job-photos', false, 512000, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = 512000, allowed_mime_types = array['image/jpeg'];

-- Is this file path inside a job of one of my garages?
create or replace function private.can_use_photo_path(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(
    p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
    and exists (
      select 1 from public.jobs j
      where j.id::text = split_part(p_name, '/', 2)
        and j.org_id::text = split_part(p_name, '/', 1)
        and j.org_id = any (private.my_org_ids())
    ), false);
$$;
revoke execute on function private.can_use_photo_path(text) from public, anon;
grant execute on function private.can_use_photo_path(text) to authenticated;

-- No update policy: a photo can't be overwritten, only deleted and added again.
create policy job_photos_read on storage.objects for select to authenticated
  using (bucket_id = 'job-photos' and private.can_use_photo_path(name));
create policy job_photos_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'job-photos' and private.can_use_photo_path(name));
create policy job_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'job-photos' and private.can_use_photo_path(name));

create table public.job_photos (
  id           uuid primary key default gen_random_uuid(),
  job_id       uuid not null,
  org_id       uuid not null,
  storage_path text not null unique,
  kind         text not null default 'other' check (kind in ('before', 'after', 'damage', 'other')),
  width        integer check (width between 1 and 10000),
  height       integer check (height between 1 and 10000),
  bytes        integer check (bytes between 1 and 512000),
  taken_at     timestamptz not null default now(),
  created_by   uuid default auth.uid() references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  foreign key (job_id, org_id) references public.jobs (id, org_id) on delete cascade
);
create index job_photos_job_org_idx on public.job_photos (job_id, org_id, created_at);
create index job_photos_created_by_idx on public.job_photos (created_by);

create or replace function private.job_photos_prepare()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_status public.job_status;
begin
  if new.storage_path is distinct from (new.org_id::text || '/' || new.job_id::text || '/' || split_part(new.storage_path, '/', 3))
     or split_part(new.storage_path, '/', 3) !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$' then
    raise exception 'photo_path_invalid' using errcode = 'P0001';
  end if;
  select j.status into v_status from public.jobs j where j.id = new.job_id and j.org_id = new.org_id;
  if v_status = 'cancelled' then raise exception 'job_closed' using errcode = 'P0001'; end if;
  perform 1 from public.jobs j where j.id = new.job_id for update; -- one photo count at a time per job
  if (select count(*) from public.job_photos p where p.job_id = new.job_id) >= 20 then
    raise exception 'too_many_photos' using errcode = 'P0001';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'job-photos' and o.name = new.storage_path) then
    raise exception 'photo_not_uploaded' using errcode = 'P0001';
  end if;
  new.created_by := auth.uid();
  new.created_at := now();
  return new;
end $$;
create trigger job_photos_prepare before insert on public.job_photos
  for each row execute function private.job_photos_prepare();
create trigger job_photos_audit after insert or delete on public.job_photos
  for each row execute function private.audit_row();
revoke execute on function private.job_photos_prepare() from public, anon, authenticated;

alter table public.job_photos enable row level security;
revoke all on public.job_photos from anon, authenticated;
grant select, delete on public.job_photos to authenticated;
grant insert (job_id, org_id, storage_path, kind, width, height, bytes, taken_at) on public.job_photos to authenticated;
create policy job_photos_select on public.job_photos for select to authenticated
  using (org_id = any ((select private.my_org_ids())::uuid[]));
create policy job_photos_insert on public.job_photos for insert to authenticated
  with check (org_id = any ((select private.my_org_ids())::uuid[]));
create policy job_photos_delete on public.job_photos for delete to authenticated
  using (org_id = any ((select private.my_org_ids())::uuid[]));
