-- Parts desk tests (Part A): parts a job needs, the garage's seller book, whom it asked, the parts list,
-- the job-close rule, the link page's expected date, and that nothing crosses garages.
-- Everything is rolled back at the end, so it leaves no data behind.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(44);

create schema t;
grant usage on schema t to authenticated, anon;
create table t.ids (k text primary key, v uuid);
create table t.tok (k text primary key, v text);
grant all on t.ids, t.tok to authenticated, anon;
create function t.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
end $$;
create function t.anon() returns void language plpgsql as $$
begin
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
end $$;
create function t.org(p_key text) returns uuid language sql stable as $$ select v from t.ids where k = p_key $$;
create function t.token(p_key text) returns text language sql stable as $$ select v from t.tok where k = p_key $$;
create function t.today() returns date language sql stable as $$ select (now() at time zone 'Asia/Kathmandu')::date $$;
create function t.st(p_key text) returns text language sql stable as $$ select status from public.part_requests where id = t.org(p_key) $$;
grant execute on all functions in schema t to authenticated, anon;

insert into auth.users (id, phone, phone_confirmed_at, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', '9779800000081', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', '9779800000082', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c1', '9779800000083', now(), 'authenticated', 'authenticated');

-- garage B: one open job and its own seller
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b1'); end $$;
insert into t.ids select 'orgB', public.create_garage('Bishnu Workshop', '+9779800000002');
insert into t.ids select 'vB', asset_id from public.add_vehicle(t.org('orgB'), 'ba 2 pa 2', '{"kind":"two_wheeler","fuel":"petrol"}', '+9779800000022', 'Hari', false);
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
  select t.org('orgB'), a.id, a.customer_id, 'x' from assets a where a.id = t.org('vB') returning id)
insert into t.ids select 'jB', id from j;
insert into t.ids select 'sB', public.save_part_seller(t.org('orgB'), 'Kalimati Parts');

-- garage A: owner and a mechanic; three open jobs on a Honda Shine
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
insert into t.ids select 'orgA', public.create_garage('Ganesh Auto', '+9779800000001');
do $$ begin perform public.invite_member(t.org('orgA'), '+9779800000083', 'mechanic'); end $$;
insert into t.ids select 'v1', asset_id from public.add_vehicle(t.org('orgA'), 'ba 86 pa 4567',
  '{"kind":"two_wheeler","fuel":"petrol","make":"Honda","model":"Shine"}', '+9779800000011', 'Ram', false);
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
  select t.org('orgA'), a.id, a.customer_id, 'Clutch' from assets a where a.id = t.org('v1') returning id)
insert into t.ids select 'j1', id from j;
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
  select t.org('orgA'), a.id, a.customer_id, 'Brakes' from assets a where a.id = t.org('v1') returning id)
insert into t.ids select 'j2', id from j;
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
  select t.org('orgA'), a.id, a.customer_id, 'Many parts' from assets a where a.id = t.org('v1') returning id)
insert into t.ids select 'j3', id from j;
insert into t.tok select 'l1', public.share_job_link(t.org('j1'));
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000c1'); perform public.accept_invites(); end $$;

-- ---------------------------------------------------------------- adding parts (the mechanic)
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000c1'); end $$;
with p as (insert into part_requests (org_id, job_id, name, part_number) values (t.org('orgA'), t.org('j1'), '  Clutch plate ', ' 22201-K ') returning id)
insert into t.ids select 'p1', id from p;
with p as (insert into part_requests (org_id, job_id, name, qty) values (t.org('orgA'), t.org('j1'), 'Brake shoe', 2) returning id)
insert into t.ids select 'p2', id from p;
with p as (insert into part_requests (org_id, job_id, name) values (t.org('orgA'), t.org('j1'), 'Chain set') returning id)
insert into t.ids select 'p3', id from p;
select is((select row(name, part_number, status, qty)::text from part_requests where id = t.org('p1')), row('Clutch plate', '22201-K', 'to_get', 1.00::numeric(6,2))::text, 'a mechanic adds a part: trimmed, "to get"');
select is((select asset_id from part_requests where id = t.org('p1')), t.org('v1'), 'the vehicle comes from the job');
select is((select created_by from part_requests where id = t.org('p1')), '00000000-0000-0000-0000-0000000000c1'::uuid, 'who added it is recorded');
select throws_ok($$insert into part_requests (org_id, job_id, name) values (t.org('orgA'), t.org('j1'), '   ')$$, '23514', null, 'a part needs a name');
select throws_ok($$insert into part_requests (org_id, job_id, name) values (t.org('orgB'), t.org('jB'), 'x')$$, '42501', null, 'nobody adds parts to another garage''s job');
select throws_ok($$insert into part_requests (org_id, job_id, name, status) values (t.org('orgA'), t.org('j1'), 'x', 'arrived')$$, '42501', null, 'the status cannot be set when adding');
insert into part_requests (org_id, job_id, name) select t.org('orgA'), t.org('j3'), 'Part ' || g from generate_series(1, 30) g;
select throws_ok($$insert into part_requests (org_id, job_id, name) values (t.org('orgA'), t.org('j3'), 'One more')$$, 'P0001', 'too_many_parts', 'at most 30 parts per job');

-- ---------------------------------------------------------------- the seller book
insert into t.ids select 's1', public.save_part_seller(t.org('orgA'), ' Teku Auto ');
select is(public.save_part_seller(t.org('orgA'), 'TEKU AUTO', '+9779812345678'), t.org('s1'), 'the same name (any case) is the same seller');
select is((select row(name, phone)::text from part_sellers where id = t.org('s1')), row('Teku Auto', '+9779812345678')::text, 'a phone is added when it had none');
select throws_ok($$select public.save_part_seller(t.org('orgA'), 'Shrestha', '01-4250000')$$, 'P0001', 'seller_invalid', 'a seller phone must be a Nepali mobile');
select throws_ok($$select public.save_part_seller(t.org('orgB'), 'Sneaky')$$, '42501', null, 'nobody adds sellers to another garage');
select throws_ok($$insert into part_sellers (org_id, name) values (t.org('orgA'), 'Direct')$$, '42501', null, 'sellers are added only through save_part_seller');

-- ---------------------------------------------------------------- asking sellers (from the garage's own phone)
select is(public.record_part_asks(array[t.org('p1'), t.org('p2')], t.org('s1')), 2, 'two parts asked of Teku Auto');
select is(t.st('p1') || ',' || t.st('p2') || ',' || t.st('p3'), 'asked,asked,to_get', 'asked parts move to "asked"; the others stay');
select ok((select asked_at is not null from part_requests where id = t.org('p1')), 'when it was asked is recorded');
select is((select count(*)::int from part_asks where seller_id = t.org('s1')), 2, 'each ask is kept');
select throws_ok($$select public.record_part_asks(array[t.org('p1'), (select id from part_requests where job_id = t.org('j3') limit 1)], t.org('s1'))$$,
  'P0001', 'parts_invalid', 'one ask is about one job''s parts');
select throws_ok($$select public.record_part_asks(array[t.org('p1')], t.org('sB'))$$, 'P0002', 'not_found', 'nobody asks with another garage''s seller');

-- ---------------------------------------------------------------- ordering and arriving
select throws_ok($$update part_requests set status = 'ordered' where id = t.org('p1')$$, 'P0001', 'expected_invalid', 'ordering needs an expected date');
select throws_ok(format($$update part_requests set status = 'ordered', expected_on = %L where id = t.org('p1')$$, t.today() + 400), 'P0001', 'expected_invalid', 'the expected date is at most a year ahead');
update part_requests set status = 'ordered', expected_on = t.today() + 3, seller_id = t.org('s1'), quality = 'genuine' where id = t.org('p1');
select is((select row(status, expected_on, seller_id, quality)::text from part_requests where id = t.org('p1')),
  row('ordered', t.today() + 3, t.org('s1'), 'genuine')::text, 'ordered from Teku Auto, genuine (the seller''s word), in 3 days');
select ok((select ordered_at is not null and updated_by = '00000000-0000-0000-0000-0000000000c1'::uuid from part_requests where id = t.org('p1')), 'when and by whom it was ordered');
select throws_ok($$update part_requests set seller_id = t.org('sB') where id = t.org('p2')$$, '23503', null, 'another garage''s seller cannot be used');
select throws_ok($$update part_requests set job_id = t.org('j2') where id = t.org('p2')$$, '42501', null, 'a part never moves to another job');
update part_requests set status = 'ordered', expected_on = t.today() - 1 where id = t.org('p2');
update part_requests set status = 'arrived' where id = t.org('p3');
select ok((select arrived_at is not null from part_requests where id = t.org('p3')), 'arrived: the time is recorded');

-- ---------------------------------------------------------------- the parts list
select is((select string_agg(name || ':' || late, ',' order by ord) from (
  select name, late, row_number() over () as ord from public.list_open_parts(t.org('orgA'), 0) limit 2) x),
  'Brake shoe:true,Clutch plate:false', 'parts list: late first, then by expected date');
select is((select count(*)::int from public.list_open_parts(t.org('orgA'), 0)), 30, 'the list shows 30 at a time');
select is((select count(*)::int from public.list_open_parts(t.org('orgA'), 30)), 2, 'and the rest on the next page (arrived parts left out)');

-- ---------------------------------------------------------------- removing
with p as (insert into part_requests (org_id, job_id, name) values (t.org('orgA'), t.org('j2'), 'Oil filter') returning id)
insert into t.ids select 'p4', id from p;
delete from part_requests where id = t.org('p1');
select is(t.st('p1'), 'ordered', 'an ordered part is not removed (mark it "not needed" instead)');
delete from part_requests where id = t.org('p4');
select is((select count(*)::int from part_requests where id = t.org('p4')), 0, 'the one who added a part can remove it before ordering');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
with p as (insert into part_requests (org_id, job_id, name) values (t.org('orgA'), t.org('j2'), 'Owner''s part') returning id)
insert into t.ids select 'p5', id from p;
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000c1'); end $$;
delete from part_requests where id = t.org('p5');
select is(t.st('p5'), 'to_get', 'a mechanic cannot remove a part someone else added');

-- ---------------------------------------------------------------- the link page
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
select is(public.get_job_by_token(t.token('l1')) -> 'parts_expected_on', 'null'::jsonb, 'no expected date on the link while the job is not waiting for parts');
update jobs set status = 'waiting_parts' where id = t.org('j1');
select is(public.get_job_by_token(t.token('l1')) ->> 'parts_expected_on', (t.today() + 3)::text, 'waiting for parts: the link shows the latest expected date');
select ok(public.get_job_by_token(t.token('l1'))::text !~ 'Clutch plate|Teku', 'the link shows no part names or sellers');

-- ---------------------------------------------------------------- the job closes
with p as (insert into part_requests (org_id, job_id, name) values (t.org('orgA'), t.org('j2'), 'Brake pad') returning id)
insert into t.ids select 'p6', id from p;
with p as (insert into part_requests (org_id, job_id, name) values (t.org('orgA'), t.org('j2'), 'Disc') returning id)
insert into t.ids select 'p7', id from p;
update part_requests set status = 'ordered', expected_on = t.today() + 2 where id = t.org('p7');
update jobs set status = 'cancelled' where id = t.org('j2');
select is(t.st('p6') || ',' || t.st('p7'), 'not_needed,ordered', 'cancelled job: unordered parts are not needed; ordered ones stay');
select throws_ok($$insert into part_requests (org_id, job_id, name) values (t.org('orgA'), t.org('j2'), 'Late add')$$, 'P0001', 'job_closed', 'no new parts on a closed job');
select throws_ok($$update part_requests set name = 'Disc 2' where id = t.org('p7')$$, 'P0001', 'job_closed', 'a closed job''s parts are not edited');
update part_requests set status = 'arrived' where id = t.org('p7');
select is(t.st('p7'), 'arrived', 'an order placed earlier can still arrive');

-- ---------------------------------------------------------------- nothing crosses garages
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b1'); end $$;
select is((select count(*)::int from part_requests where org_id = t.org('orgA')), 0, 'garage B sees none of A''s parts');
select is((select count(*)::int from part_sellers where org_id = t.org('orgA')) + (select count(*)::int from part_asks where org_id = t.org('orgA')), 0, 'garage B sees none of A''s sellers or asks');
select is((select count(*)::int from public.list_open_parts(t.org('orgA'), 0)), 0, 'garage B gets an empty parts list for A');
update part_requests set status = 'not_needed' where org_id = t.org('orgA');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
select is(t.st('p2'), 'ordered', 'garage B cannot change A''s parts');
do $$ begin perform t.anon(); end $$;
select throws_ok($$select count(*) from public.part_requests$$, '42501', null, 'anonymous users cannot read parts');
reset role;
select ok((select bool_and(position('98123' in coalesce(diff::text, '')) = 0) from audit_log where entity in ('part_sellers', 'part_requests')), 'no seller phone numbers in the audit log');

select * from finish();
rollback;
