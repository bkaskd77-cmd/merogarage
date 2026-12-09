-- Migration 035: the garage owner's own udharo day choices (the customer picks one on the receipt link), and the
-- delivered event says how the job was delivered (paid in full or on udharo).
-- Everything is rolled back at the end, so it leaves no data behind.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(14);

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
create function t.id(p_key text) returns uuid language sql stable as $$ select v from t.ids where k = p_key $$;
create function t.token(p_key text) returns text language sql stable as $$ select v from t.tok where k = p_key $$;
create function t.delivered(p_job text) returns jsonb language sql stable as $$
  select e.detail from public.job_events e where e.job_id = t.id(p_job) and e.kind = 'status' and e.status = 'delivered' $$;
grant execute on all functions in schema t to authenticated, anon;

insert into auth.users (id, phone, phone_confirmed_at, aud, role) values
  ('00000000-0000-0000-0000-0000000000a8', '9779800000071', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000d8', '9779800000072', now(), 'authenticated', 'authenticated');

do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a8'); end $$;
insert into t.ids select 'org', public.create_garage('Ganesh Auto', '+9779800000001');
do $$ begin perform public.invite_member(t.id('org'), '+9779800000072', 'cashier'); end $$;
insert into t.ids select 'v1', asset_id from public.add_vehicle(t.id('org'), 'ba 89 pa 1', '{"kind":"two_wheeler","fuel":"petrol"}', '+9779800000011', 'Ram', false);
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
  select t.id('org'), a.id, a.customer_id, 'Servicing' from assets a where a.id = t.id('v1') returning id)
insert into t.ids select 'j1', id from j;
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
  select t.id('org'), a.id, a.customer_id, 'Wash' from assets a where a.id = t.id('v1') returning id)
insert into t.ids select 'j2', id from j;
insert into job_lines (job_id, org_id, kind, description, qty, unit_price_paisa) values
  (t.id('j1'), t.id('org'), 'labour', 'Full service', 1, 50000),
  (t.id('j2'), t.id('org'), 'labour', 'Wash', 1, 20000);
insert into payments (org_id, job_id, amount_paisa, method) values (t.id('org'), t.id('j1'), 20000, 'cash'), (t.id('org'), t.id('j2'), 20000, 'qr');
update jobs set status = 'delivered' where id in (t.id('j1'), t.id('j2'));
insert into t.tok select 'l1', public.share_job_link(t.id('j1'));
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000d8'); perform public.accept_invites(); end $$;

-- ---------------------------------------------------------------- how it was delivered
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a8'); end $$;
select is(t.delivered('j1'), '{"total_paisa": 50000, "paid_paisa": 20000, "balance_paisa": 30000}'::jsonb, 'delivered with Rs 300 on udharo');
select is(t.delivered('j2')->>'balance_paisa', '0', 'delivered paid in full');

-- ---------------------------------------------------------------- the owner's day choices
select is((select udharo_days from organizations where id = t.id('org')), '{7,15,30}'::smallint[], 'a new garage offers 7, 15 or 30 days');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000d8'); end $$;
select throws_ok($$select public.set_udharo_days(t.id('org'), array[3, 10])$$, '42501', 'forbidden', 'a cashier cannot change the udharo days');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a8'); end $$;
select throws_ok($$select public.set_udharo_days(t.id('org'), array[3, 10, 20, 40])$$, 'P0001', 'days_invalid', 'at most 3 choices');
select throws_ok($$select public.set_udharo_days(t.id('org'), array[0])$$, 'P0001', 'days_invalid', 'at least 1 day');
select throws_ok($$select public.set_udharo_days(t.id('org'), array[91])$$, 'P0001', 'days_invalid', 'at most 90 days');
select throws_ok($$select public.set_udharo_days(t.id('org'), array[]::int[])$$, 'P0001', 'days_invalid', 'at least one choice');
select is(public.set_udharo_days(t.id('org'), array[10, 3, 10]), '{3,10}'::smallint[], 'the owner sets 3 and 10 days (sorted, no repeats)');
select ok(exists (select 1 from audit_log where entity = 'organization_udharo_days' and entity_id = t.id('org')), 'the change is audited');

-- ---------------------------------------------------------------- the customer picks one of them
do $$ begin perform t.anon(); end $$;
select is(public.get_job_by_token(t.token('l1'))->'pay_days', '[3, 10]'::jsonb, 'the receipt link offers the garage''s choices');
select throws_ok($$select public.confirm_balance(t.token('l1'), 30000, 7)$$, 'P0001', 'invalid_days', 'a day count the garage did not offer is refused');
select is(public.confirm_balance(t.token('l1'), 30000, 10), 'confirmed', 'the customer confirms within 10 days');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a8'); end $$;
select is((select pay_by - (now() at time zone 'Asia/Kathmandu')::date from balance_confirmations where job_id = t.id('j1')), 10, 'pay-by is 10 days from today');

select * from finish();
rollback;
