-- Parts on work lines (migration 030): a part to get belongs to its line on the same job, a line can carry one
-- part, the link is set once and never moves (migration 031), deleting a line drops parts not yet ordered, and the
-- parts list shows the line's name.
-- Everything is rolled back at the end, so it leaves no data behind.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(15);

create schema t;
grant usage on schema t to authenticated;
create table t.ids (k text primary key, v uuid);
grant all on t.ids to authenticated;
create function t.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
end $$;
create function t.id(p_key text) returns uuid language sql stable as $$ select v from t.ids where k = p_key $$;
grant execute on all functions in schema t to authenticated;

insert into auth.users (id, phone, phone_confirmed_at, aud, role) values
  ('00000000-0000-0000-0000-0000000000a4', '9779800000084', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b4', '9779800000085', now(), 'authenticated', 'authenticated');

-- garage B: a job with a line
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b4'); end $$;
insert into t.ids select 'orgB', public.create_garage('Bishnu Workshop', '+9779800000002');
insert into t.ids select 'vB', asset_id from public.add_vehicle(t.id('orgB'), 'ba 2 pa 2', '{"kind":"two_wheeler","fuel":"petrol"}', '+9779800000022', 'Hari', false);
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
  select t.id('orgB'), a.id, a.customer_id, 'x' from assets a where a.id = t.id('vB') returning id)
insert into t.ids select 'jB', id from j;
with l as (insert into job_lines (job_id, org_id, kind, description, qty, unit_price_paisa) values (t.id('jB'), t.id('orgB'), 'part', 'Brake shoe', 1, 0) returning id)
insert into t.ids select 'lB', id from l;

-- garage A: two jobs, lines on the first
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a4'); end $$;
insert into t.ids select 'orgA', public.create_garage('Ganesh Auto', '+9779800000001');
insert into t.ids select 'v1', asset_id from public.add_vehicle(t.id('orgA'), 'ba 86 pa 4567', '{"kind":"two_wheeler","fuel":"petrol"}', '+9779800000011', 'Ram', false);
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
  select t.id('orgA'), a.id, a.customer_id, 'Clutch' from assets a where a.id = t.id('v1') returning id)
insert into t.ids select 'j1', id from j;
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
  select t.id('orgA'), a.id, a.customer_id, 'Brakes' from assets a where a.id = t.id('v1') returning id)
insert into t.ids select 'j2', id from j;
with l as (insert into job_lines (job_id, org_id, kind, description, qty, unit_price_paisa) values (t.id('j1'), t.id('orgA'), 'part', 'Clutch plate', 1, 50000) returning id)
insert into t.ids select 'l1', id from l;
with l as (insert into job_lines (job_id, org_id, kind, description, qty, unit_price_paisa) values (t.id('j1'), t.id('orgA'), 'part', 'Chain set', 1, 0) returning id)
insert into t.ids select 'l2', id from l;
with l as (insert into job_lines (job_id, org_id, kind, description, qty, unit_price_paisa) values (t.id('j2'), t.id('orgA'), 'part', 'Brake pad', 2, 0) returning id)
insert into t.ids select 'l3', id from l;

-- ---------------------------------------------------------------- linking
with p as (insert into part_requests (org_id, job_id, name, line_id) values (t.id('orgA'), t.id('j1'), 'Clutch plate', t.id('l1')) returning id)
insert into t.ids select 'p1', id from p;
select is((select line_id from part_requests where id = t.id('p1')), t.id('l1'), 'a part to get is linked to its work line');
select throws_ok($$insert into part_requests (org_id, job_id, name, line_id) values (t.id('orgA'), t.id('j1'), 'Again', t.id('l1'))$$,
  '23505', null, 'a line carries at most one part to get');
select throws_ok($$insert into part_requests (org_id, job_id, name, line_id) values (t.id('orgA'), t.id('j1'), 'Wrong job', t.id('l3'))$$,
  'P0002', 'not_found', 'the line must be on the same job');
select throws_ok($$insert into part_requests (org_id, job_id, name, line_id) values (t.id('orgA'), t.id('j1'), 'Other garage', t.id('lB'))$$,
  'P0002', 'not_found', 'never a line of another garage');
update part_requests set line_id = t.id('l2') where id = t.id('p1');
update part_requests set line_id = null where id = t.id('p1');
select is((select line_id from part_requests where id = t.id('p1')), t.id('l1'), 'a part never moves to another line, and the app cannot unlink it');

-- the parts list shows the line's current name and quantity
update job_lines set description = 'Clutch plate set', qty = 2 where id = t.id('l1');
select is((select row(name, qty)::text from public.list_open_parts(t.id('orgA')) where id = t.id('p1')),
  row('Clutch plate set', 2.00::numeric(6,2))::text, 'the parts list follows the line''s name and quantity');

-- ---------------------------------------------------------------- deleting a line
with p as (insert into part_requests (org_id, job_id, name, line_id) values (t.id('orgA'), t.id('j1'), 'Chain set', t.id('l2')) returning id)
insert into t.ids select 'p2', id from p;
delete from job_lines where id = t.id('l2');
select is((select row(status, line_id)::text from part_requests where id = t.id('p2')), row('not_needed', null::uuid)::text,
  'deleting a line: its part not yet ordered is no longer needed');

with p as (insert into part_requests (org_id, job_id, name, line_id) values (t.id('orgA'), t.id('j2'), 'Brake pad', t.id('l3')) returning id)
insert into t.ids select 'p3', id from p;
update part_requests set status = 'ordered', expected_on = (now() at time zone 'Asia/Kathmandu')::date + 2 where id = t.id('p3');
delete from job_lines where id = t.id('l3');
select is((select row(status, line_id)::text from part_requests where id = t.id('p3')), row('ordered', null::uuid)::text,
  'deleting a line: an ordered part stays ordered (it is coming), without its line');
select is((select name from public.list_open_parts(t.id('orgA')) where id = t.id('p3')), 'Brake pad',
  'without a line the list shows the part''s own name');

-- older app versions: a part without a line still works
with p as (insert into part_requests (org_id, job_id, name) values (t.id('orgA'), t.id('j1'), 'Spark plug') returning id)
insert into t.ids select 'p4', id from p;
select is((select count(*)::int from part_requests where job_id = t.id('j1') and line_id is null and name = 'Spark plug'), 1,
  'a part can still be added without a line');

-- putting a part without a line on the bill: linked once to a new line of the same job
with l as (insert into job_lines (job_id, org_id, kind, description, qty, unit_price_paisa) values (t.id('j1'), t.id('orgA'), 'part', 'Spark plug', 1, 30000) returning id)
insert into t.ids select 'l4', id from l;
select throws_ok($$update part_requests set line_id = t.id('lB') where id = t.id('p4')$$, 'P0002', 'not_found', 'only a line of the same job');
update part_requests set status = 'arrived' where id = t.id('p4');
update part_requests set line_id = t.id('l4') where id = t.id('p4');
select is((select row(status, line_id)::text from part_requests where id = t.id('p4')), row('arrived', t.id('l4'))::text,
  'an arrived part without a line is put on the bill by linking it to the new line');
with p as (insert into part_requests (org_id, job_id, name) values (t.id('orgA'), t.id('j1'), 'Air filter') returning id)
insert into t.ids select 'p5', id from p;
select throws_ok($$update part_requests set line_id = t.id('l4') where id = t.id('p5')$$, '23505', null, 'a line still carries one part only');

-- garage B sees none of it
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b4'); end $$;
select is((select count(*)::int from part_requests where org_id = t.id('orgA')), 0, 'garage B sees no parts of garage A');
select is((select count(*)::int from public.list_open_parts(t.id('orgA'))), 0, 'garage B gets nothing from garage A''s parts list');

select * from finish();
rollback;
