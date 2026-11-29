-- Step 3 Part C tests: private photo bucket, storage rules, photo records.
-- Everything is rolled back at the end, so it leaves no data behind.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(18);

create schema t;
grant usage on schema t to authenticated, anon;
create table t.ids (k text primary key, v uuid);
create table t.txt (k text primary key, v text);
grant all on t.ids, t.txt to authenticated, anon;
create function t.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
end $$;
create function t.org(p_key text) returns uuid language sql stable as $$ select v from t.ids where k = p_key $$;
create function t.path(p_org text, p_job text) returns text language sql volatile as $$
  select t.org(p_org)::text || '/' || t.org(p_job)::text || '/' || gen_random_uuid()::text || '.jpg' $$;
create function t.p(p_key text) returns text language sql stable as $$ select v from t.txt where k = p_key $$;
grant execute on all functions in schema t to authenticated, anon;

insert into auth.users (id, phone, phone_confirmed_at, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', '9779800000001', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', '9779800000002', now(), 'authenticated', 'authenticated');

do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b1'); end $$;
insert into t.ids select 'orgB', public.create_garage('Bishnu Workshop', '+9779800000002');
insert into t.ids select 'vB', asset_id from public.add_vehicle(t.org('orgB'), 'ba 2 pa 2', '{"kind":"two_wheeler","fuel":"petrol"}', '+9779800000022', 'Hari', false);
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
  select t.org('orgB'), a.id, a.customer_id, 'x' from assets a where a.id = t.org('vB') returning id)
insert into t.ids select 'jB', id from j;

do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
insert into t.ids select 'orgA', public.create_garage('Ganesh Auto', '+9779800000001');
insert into t.ids select 'vA', asset_id from public.add_vehicle(t.org('orgA'), 'ba 1 pa 1', '{"kind":"two_wheeler","fuel":"petrol"}', '+9779800000011', 'Ram', false);
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
  select t.org('orgA'), a.id, a.customer_id, 'Servicing' from assets a where a.id = t.org('vA') returning id)
insert into t.ids select 'jA', id from j;
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
  select t.org('orgA'), a.id, a.customer_id, 'Brakes' from assets a where a.id = t.org('vA') returning id)
insert into t.ids select 'jA2', id from j;

-- ---------------------------------------------------------------- bucket and uploads
insert into t.txt select 'p1', t.path('orgA', 'jA');
select lives_ok($$insert into storage.objects (bucket_id, name) values ('job-photos', t.p('p1'))$$, 'staff can upload a photo to their own job');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('job-photos', t.path('orgB', 'jB'))$$,
  '42501', null, 'staff cannot upload into another garage');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('job-photos', t.path('orgA', 'jB'))$$,
  '42501', null, 'staff cannot upload to another garage''s job under their own folder');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('job-photos', t.org('orgA')::text || '/' || t.org('jA')::text || '/../x.png')$$,
  '42501', null, 'odd file names are refused');

-- ---------------------------------------------------------------- photo records
select lives_ok($$insert into job_photos (job_id, org_id, storage_path, kind, bytes) values (t.org('jA'), t.org('orgA'), t.p('p1'), 'before', 250000)$$,
  'an uploaded photo can be added to the job');
insert into t.txt select 'p2', t.path('orgA', 'jA2');
insert into storage.objects (bucket_id, name) values ('job-photos', t.p('p2'));
select throws_ok($$insert into job_photos (job_id, org_id, storage_path) values (t.org('jA'), t.org('orgA'), t.p('p2'))$$,
  'P0001', 'photo_path_invalid', 'a photo from another job''s folder is refused');
select throws_ok($$insert into job_photos (job_id, org_id, storage_path) values (t.org('jA'), t.org('orgA'), t.path('orgA', 'jA'))$$,
  'P0001', 'photo_not_uploaded', 'a photo record needs the uploaded file');
select throws_ok($$update job_photos set kind = 'after'$$, '42501', null, 'photo records cannot be changed, only added or removed');

-- ---------------------------------------------------------------- limits
insert into storage.objects (bucket_id, name)
  select 'job-photos', t.org('orgA')::text || '/' || t.org('jA')::text || '/' || gen_random_uuid()::text || '.jpg' from generate_series(1, 20);
insert into job_photos (job_id, org_id, storage_path)
  select t.org('jA'), t.org('orgA'), o.name from storage.objects o
  where o.bucket_id = 'job-photos' and o.name like t.org('orgA')::text || '/' || t.org('jA')::text || '/%' and o.name <> t.p('p1')
  limit 19;
select throws_ok($$insert into job_photos (job_id, org_id, storage_path)
  select t.org('jA'), t.org('orgA'), o.name from storage.objects o
  where o.bucket_id = 'job-photos' and o.name like t.org('orgA')::text || '/' || t.org('jA')::text || '/%'
    and not exists (select 1 from job_photos p where p.storage_path = o.name) limit 1$$,
  'P0001', 'too_many_photos', 'at most 20 photos per job');
update jobs set status = 'cancelled' where id = t.org('jA2');
select throws_ok($$insert into job_photos (job_id, org_id, storage_path) values (t.org('jA2'), t.org('orgA'), t.p('p2'))$$,
  'P0001', 'job_closed', 'no photos on a cancelled job');
select lives_ok($$delete from job_photos where storage_path = t.p('p1')$$, 'staff can remove a photo record');
select is((select count(*)::int from audit_log where entity = 'job_photos' and action = 'delete'), 1, 'removing a photo is audited');

-- ---------------------------------------------------------------- bucket settings (read as the database owner; apps can't read them)
reset role;
select is((select public from storage.buckets where id = 'job-photos'), false, 'the photo bucket is private');
select is((select file_size_limit from storage.buckets where id = 'job-photos'), 512000::bigint, 'photos are limited to 500 KB');

-- ---------------------------------------------------------------- garage B and anonymous
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b1'); end $$;
select is((select count(*)::int from storage.objects where bucket_id = 'job-photos'), 0, 'B cannot see A''s photo files');
select is((select count(*)::int from job_photos), 0, 'B cannot see A''s photo records');
reset role;
do $$ begin
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
end $$;
select is((select count(*)::int from storage.objects where bucket_id = 'job-photos'), 0, 'anonymous users cannot see photo files');
select throws_ok($$select count(*) from job_photos$$, '42501', null, 'anonymous users cannot read photo records');

select * from finish();
rollback;
