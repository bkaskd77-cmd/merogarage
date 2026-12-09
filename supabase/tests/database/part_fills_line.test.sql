-- Migration 033: the seller and quality of an ordered part are copied onto its work line (open jobs only; parts of
-- closed jobs cannot change),
-- without changing the line total or the estimate version.
-- Everything is rolled back at the end, so it leaves no data behind.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(5);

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
  ('00000000-0000-0000-0000-0000000000a6', '9779800000090', now(), 'authenticated', 'authenticated');

do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a6'); end $$;
insert into t.ids select 'org', public.create_garage('Ganesh Auto', '+9779800000001');
insert into t.ids select 'v1', asset_id from public.add_vehicle(t.id('org'), 'ba 90 pa 1', '{"kind":"two_wheeler","fuel":"petrol"}', '+9779800000011', 'Ram', false);
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
  select t.id('org'), a.id, a.customer_id, 'Brakes' from assets a where a.id = t.id('v1') returning id)
insert into t.ids select 'j1', id from j;
with l as (insert into job_lines (job_id, org_id, kind, description, qty, unit_price_paisa, part_source, seller_name)
  values (t.id('j1'), t.id('org'), 'part', 'Brake shoe', 1, 100000, 'local_seller', 'Old shop') returning id)
insert into t.ids select 'l1', id from l;
with p as (insert into part_requests (org_id, job_id, name, line_id) values (t.id('org'), t.id('j1'), 'Brake shoe', t.id('l1')) returning id)
insert into t.ids select 'p1', id from p;
insert into t.ids select 'yamaha', public.save_part_seller(t.id('org'), 'Yamaha Shop');
create temp table before_ver as select estimate_version from jobs where id = t.id('j1');

update part_requests set status = 'ordered', expected_on = (now() at time zone 'Asia/Kathmandu')::date + 1,
  seller_id = t.id('yamaha'), quality = 'genuine' where id = t.id('p1');
select is((select row(part_source, seller_name)::text from job_lines where id = t.id('l1')), row('genuine_dealer', 'Yamaha Shop')::text,
  'ordering copies the seller and quality onto the line (the parts desk wins)');
select is((select estimate_version from jobs where id = t.id('j1')), (select estimate_version from before_ver), 'the estimate version does not change');
select is((select line_total_paisa from job_lines where id = t.id('l1')), 100000::bigint, 'the price stays');

update part_requests set quality = null where id = t.id('p1');
select is((select part_source from job_lines where id = t.id('l1')), 'genuine_dealer', 'clearing the quality keeps what the line has');

insert into t.ids select 'bajaj', public.save_part_seller(t.id('org'), 'Bajaj Parts');
update part_requests set seller_id = t.id('bajaj') where id = t.id('p1');
select is((select seller_name from job_lines where id = t.id('l1')), 'Bajaj Parts', 'another seller on the order: the line follows');

select * from finish();
rollback;
