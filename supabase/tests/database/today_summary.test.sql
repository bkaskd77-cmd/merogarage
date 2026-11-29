-- Step 6 Part A tests: Today summary (Nepal day and month, voided payments, roles, security).
-- Everything is rolled back at the end, so it leaves no data behind.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(24);

create schema t;
grant usage on schema t to authenticated, anon;
create table t.ids (k text primary key, v uuid);
grant all on t.ids to authenticated, anon;
create function t.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
end $$;
create function t.org(p_key text) returns uuid language sql stable as $$ select v from t.ids where k = p_key $$;
create function t.today() returns date language sql stable as $$ select (now() at time zone 'Asia/Kathmandu')::date $$;
create function t.day_start() returns timestamptz language sql stable as $$ select t.today()::timestamp at time zone 'Asia/Kathmandu' $$;
create function t.s(p_month date default null) returns jsonb language sql stable as $$ select public.today_summary(t.org('orgA'), p_month) $$;
grant execute on all functions in schema t to authenticated, anon;

insert into auth.users (id, phone, phone_confirmed_at, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', '9779800000091', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', '9779800000092', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c1', '9779800000093', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000d1', '9779800000094', now(), 'authenticated', 'authenticated');

do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b1'); end $$;
insert into t.ids select 'orgB', public.create_garage('Bishnu Workshop', '+9779800000002');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
insert into t.ids select 'orgA', public.create_garage('Ganesh Auto', '+9779800000001');
do $$ begin
  perform public.invite_member(t.org('orgA'), '+9779800000093', 'mechanic');
  perform public.invite_member(t.org('orgA'), '+9779800000094', 'cashier');
end $$;
insert into t.ids select 'v1', asset_id from public.add_vehicle(t.org('orgA'), 'ba 86 pa 4567', '{"kind":"two_wheeler","fuel":"petrol"}', '+9779800000011', 'Ram', true);
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
  select t.org('orgA'), a.id, a.customer_id, 'Noise' from assets a where a.id = t.org('v1') returning id)
insert into t.ids select 'j1', id from j;
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
  select t.org('orgA'), a.id, a.customer_id, 'Brakes' from assets a where a.id = t.org('v1') returning id)
insert into t.ids select 'j2', id from j;
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
  select t.org('orgA'), a.id, a.customer_id, 'Servicing' from assets a where a.id = t.org('v1') returning id)
insert into t.ids select 'j3', id from j;
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
  select t.org('orgA'), a.id, a.customer_id, 'Old job' from assets a where a.id = t.org('v1') returning id)
insert into t.ids select 'j4', id from j;
insert into job_lines (job_id, org_id, kind, description, qty, unit_price_paisa) values
  (t.org('j2'), t.org('orgA'), 'part', 'Brake shoe', 1, 100000),
  (t.org('j3'), t.org('orgA'), 'labour', 'Full service', 1, 300000);
update jobs set status = 'working' where id = t.org('j2');
update jobs set status = 'delivered' where id = t.org('j3');
insert into payments (org_id, job_id, amount_paisa, method) values
  (t.org('orgA'), t.org('j2'), 40000, 'cash'),
  (t.org('orgA'), t.org('j2'), 10000, 'cash'),
  (t.org('orgA'), t.org('j3'), 100000, 'qr'),
  (t.org('orgA'), t.org('j3'), 50000, 'bank'),
  (t.org('orgA'), t.org('j3'), 20000, 'cash'),
  (t.org('orgA'), t.org('j3'), 30000, 'cash');
select public.void_payment((select id from payments where amount_paisa = 20000), 'Typed wrong amount');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000c1'); perform public.accept_invites(); end $$;
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000d1'); perform public.accept_invites(); end $$;

-- Move some rows across the Nepal midnight (rolled back at the end).
reset role;
alter table payments disable trigger user;
update payments set received_at = t.day_start() where amount_paisa = 10000;                       -- 00:00 today: counts today
update payments set received_at = t.day_start() - interval '1 minute' where amount_paisa = 30000; -- 23:59 yesterday
alter table payments enable trigger user;
alter table jobs disable trigger user;
update jobs set created_at = t.day_start() - interval '1 hour' where id = t.org('j4');
alter table jobs enable trigger user;

-- ---------------------------------------------------------------- owner
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
select is((t.s() ->> 'today')::date, t.today(), 'today is the Nepal date');
select is((t.s() -> 'money' ->> 'today_paisa')::bigint, 200000::bigint, 'money today: from 00:00 Nepal time, voided payment left out');
select is((t.s() -> 'money' ->> 'cash_paisa')::bigint, 50000::bigint, 'cash today');
select is((t.s() -> 'money' ->> 'qr_paisa')::bigint, 100000::bigint, 'QR today');
select is((t.s() -> 'money' ->> 'bank_paisa')::bigint, 50000::bigint, 'bank today');
select is((t.s(t.today() - 10) -> 'money' ->> 'month_paisa')::bigint, 230000::bigint, 'month so far includes yesterday');
select is((t.s(t.today() - 10) -> 'money' ->> 'month_start')::date, t.today() - 10, 'month starts where the app says (BS month)');
select is((t.s() -> 'money' ->> 'month_paisa')::bigint, 200000::bigint, 'no month start: counts from today');
select is((t.s(t.today() - 40) -> 'money' ->> 'month_paisa')::bigint, 200000::bigint, 'a month start too far back is ignored');
select is((t.s(t.today() + 1) -> 'money' ->> 'month_paisa')::bigint, 200000::bigint, 'a month start in the future is ignored');
select is((t.s() -> 'jobs' ->> 'new_today')::int, 3, 'new jobs today (yesterday''s not counted)');
select is((t.s() -> 'jobs' ->> 'delivered_today')::int, 1, 'delivered today');
select is((t.s() -> 'jobs' ->> 'received')::int, 2, 'open: received');
select is((t.s() -> 'jobs' ->> 'working')::int, 1, 'open: working');
select is((t.s() -> 'dues' ->> 'due_paisa')::bigint, 120000::bigint, 'udharo total');
select is((t.s() -> 'dues' ->> 'customers')::int, 1, 'udharo customers');
select is((t.s() -> 'reminders' ->> 'due_today')::int, 0, 'reminders due today');
select is((t.s() -> 'reminders' ->> 'sent_30d')::int, 0, 'reminders sent');

-- ---------------------------------------------------------------- roles
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000c1'); end $$;
select ok(t.s() -> 'money' = 'null'::jsonb, 'a mechanic does not get income totals');
select is((t.s() -> 'jobs' ->> 'new_today')::int, 3, 'a mechanic still sees the jobs');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000d1'); end $$;
select is((t.s() -> 'money' ->> 'today_paisa')::bigint, 200000::bigint, 'a cashier sees income totals');

-- ---------------------------------------------------------------- garage B and anonymous
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b1'); end $$;
select throws_ok($$select public.today_summary(t.org('orgA'))$$, '42501', 'forbidden', 'garage B cannot read A''s summary');
select is((public.today_summary(t.org('orgB')) -> 'money' ->> 'today_paisa')::bigint, 0::bigint, 'garage B sees only its own (empty) numbers');
reset role;
do $$ begin
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
end $$;
select throws_ok($$select public.today_summary(gen_random_uuid())$$, '42501', null, 'anonymous users cannot read summaries');

select * from finish();
rollback;
