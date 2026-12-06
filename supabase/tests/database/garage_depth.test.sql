-- Garage depth tests (Parts A and B): udharo the customer confirms on the receipt link, udharo ageing, garage reports.
-- Everything is rolled back at the end, so it leaves no data behind.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(55);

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
create function t.link(p_key text) returns jsonb language sql stable as $$ select public.get_job_by_token(t.token(p_key)) $$;
create function t.due(p_name text) returns text language sql stable as $$
  select row(d.due_paisa, d.confirmed_paisa, d.unconfirmed_jobs, d.pay_by, d.pay_by_passed)::text
  from public.list_dues(t.org('orgA'), 50, 0) d where d.customer_name = p_name $$;
create function t.age(p_bucket text) returns text language sql stable as $$
  select row(a.jobs, a.customers, a.due_paisa, a.confirmed_paisa)::text from public.dues_ageing(t.org('orgA')) a where a.bucket = p_bucket $$;
create function t.rep(p_from date, p_to date) returns jsonb language sql stable as $$ select public.garage_report(t.org('orgA'), p_from, p_to) $$;
grant execute on all functions in schema t to authenticated, anon;

insert into auth.users (id, phone, phone_confirmed_at, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', '9779800000091', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', '9779800000092', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c1', '9779800000093', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000d1', '9779800000094', now(), 'authenticated', 'authenticated');

-- garage B: one delivered job with a link
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b1'); end $$;
insert into t.ids select 'orgB', public.create_garage('Bishnu Workshop', '+9779800000002');
insert into t.ids select 'vB', asset_id from public.add_vehicle(t.org('orgB'), 'ba 2 pa 2', '{"kind":"two_wheeler","fuel":"petrol"}', '+9779800000022', 'Hari', false);
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
  select t.org('orgB'), a.id, a.customer_id, 'x' from assets a where a.id = t.org('vB') returning id)
insert into t.ids select 'jB', id from j;
insert into job_lines (job_id, org_id, kind, description, qty, unit_price_paisa) values (t.org('jB'), t.org('orgB'), 'labour', 'Service', 1, 90000);
update jobs set status = 'delivered' where id = t.org('jB');

-- garage A: owner, a mechanic and a cashier; Ram and Sita owe money
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
insert into t.ids select 'orgA', public.create_garage('Ganesh Auto', '+9779800000001');
do $$ begin
  perform public.invite_member(t.org('orgA'), '+9779800000093', 'mechanic');
  perform public.invite_member(t.org('orgA'), '+9779800000094', 'cashier');
end $$;
insert into t.ids select 'v1', asset_id from public.add_vehicle(t.org('orgA'), 'ba 86 pa 4567', '{"kind":"two_wheeler","fuel":"petrol"}', '+9779800000011', 'Ram', false);
insert into t.ids select 'v2', asset_id from public.add_vehicle(t.org('orgA'), 'ba 87 pa 1111', '{"kind":"car","fuel":"petrol"}', '+9779800000012', 'Sita', false);
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
  select t.org('orgA'), a.id, a.customer_id, 'Servicing' from assets a where a.id = t.org('v1') returning id)
insert into t.ids select 'j1', id from j;
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
  select t.org('orgA'), a.id, a.customer_id, 'Servicing' from assets a where a.id = t.org('v2') returning id)
insert into t.ids select 'j2', id from j;
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
  select t.org('orgA'), a.id, a.customer_id, 'Brakes' from assets a where a.id = t.org('v2') returning id)
insert into t.ids select 'j3', id from j;
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
  select t.org('orgA'), a.id, a.customer_id, 'Wash' from assets a where a.id = t.org('v1') returning id)
insert into t.ids select 'j4', id from j;
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
  select t.org('orgA'), a.id, a.customer_id, 'Still open' from assets a where a.id = t.org('v1') returning id)
insert into t.ids select 'j5', id from j;
insert into job_lines (job_id, org_id, kind, description, qty, unit_price_paisa) values
  (t.org('j1'), t.org('orgA'), 'labour', 'Full  service', 1, 300000),
  (t.org('j1'), t.org('orgA'), 'part', 'Engine oil', 1, 100000),
  (t.org('j2'), t.org('orgA'), 'labour', 'full service', 1, 200000),
  (t.org('j3'), t.org('orgA'), 'labour', 'Brake fix', 1, 50000),
  (t.org('j4'), t.org('orgA'), 'other', 'Washing', 1, 10000);
insert into payments (org_id, job_id, amount_paisa, method) values (t.org('orgA'), t.org('j1'), 100000, 'cash');
update jobs set status = 'delivered' where id = t.org('j1');
update jobs set status = 'delivered' where id = t.org('j2');
update jobs set status = 'delivered' where id = t.org('j3');
update jobs set status = 'delivered' where id = t.org('j4');
insert into t.tok select 'l1', public.share_job_link(t.org('j1'));
insert into t.tok select 'l2', public.share_job_link(t.org('j2'));
insert into t.tok select 'l5', public.share_job_link(t.org('j5'));
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000c1'); perform public.accept_invites(); end $$;
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000d1'); perform public.accept_invites(); end $$;

-- Sita's brake job was delivered 45 days ago, Ram's wash 100 days ago (rolled back at the end).
reset role;
alter table jobs disable trigger user;
update jobs set created_at = now() - interval '46 days', delivered_at = now() - interval '45 days' where id = t.org('j3');
update jobs set created_at = now() - interval '101 days', delivered_at = now() - interval '100 days' where id = t.org('j4');
alter table jobs enable trigger user;

-- ---------------------------------------------------------------- the customer confirms on the link
do $$ begin perform t.anon(); end $$;
select throws_ok($$select public.confirm_balance(t.token('l1'), 300000, 10)$$, 'P0001', 'invalid_days', 'only 7, 15 or 30 days');
select throws_ok($$select public.confirm_balance('not-a-token', 300000, 7)$$, 'P0001', 'invalid_link', 'a wrong link is refused');
select is(public.confirm_balance(t.token('l1'), 299999, 15), 'changed', 'a different amount than the balance is refused');
select is(public.confirm_balance(t.token('l5'), 0, 7), 'not_due', 'a job that is not delivered has nothing to confirm');
select is(public.confirm_balance(t.token('l1'), 300000, 15), 'confirmed', 'the customer confirms Rs 3,000 within 15 days');
select is(public.confirm_balance(t.token('l1'), 300000, 7), 'already', 'confirming again changes nothing');
select is((t.link('l1') -> 'confirmation' ->> 'amount_paisa')::bigint, 300000::bigint, 'the link shows the confirmed amount');
select is((t.link('l1') -> 'confirmation' ->> 'pay_by')::date, t.today() + 15, 'pay-by date = Nepal today + 15 days');
select is((t.link('l1') -> 'receipt' ->> 'number')::int, 1, 'the link shows the receipt number');
select is(t.link('l1') -> 'pay_days', '[7, 15, 30]'::jsonb, 'the link offers 7, 15 and 30 days');
select throws_ok($$select count(*) from public.balance_confirmations$$, '42501', null, 'anonymous users cannot read confirmations');

-- ---------------------------------------------------------------- the balance grows: confirm again
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
select is((select count(*)::int from balance_confirmations where job_id = t.org('j1')), 1, 'the garage sees the confirmation');
select public.void_payment((select id from payments where job_id = t.org('j1')), 'Entered by mistake');
select is(t.due('Ram')::text, row(410000::bigint, 0::bigint, 2, null::date, false)::text, 'balance grew to Rs 4,000: no longer confirmed');
do $$ begin perform t.anon(); end $$;
select ok(t.link('l1') -> 'confirmation' = 'null'::jsonb, 'the link asks again');
select is(public.confirm_balance(t.token('l1'), 400000, 7), 'confirmed', 'the customer confirms Rs 4,000 within 7 days');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
insert into payments (org_id, job_id, amount_paisa, method) values (t.org('orgA'), t.org('j1'), 150000, 'cash');
select is(t.due('Ram')::text, row(260000::bigint, 250000::bigint, 1, t.today() + 7, false)::text, 'a part payment keeps the confirmation');

-- ---------------------------------------------------------------- the job changes: new receipt, confirm again
update jobs set status = 'ready' where id = t.org('j1');
insert into job_lines (job_id, org_id, kind, description, qty, unit_price_paisa) values (t.org('j1'), t.org('orgA'), 'labour', 'Wheel alignment', 1, 50000);
update jobs set status = 'delivered' where id = t.org('j1');
do $$ begin perform t.anon(); end $$;
select ok(t.link('l1') -> 'confirmation' = 'null'::jsonb, 'a replaced receipt needs a new confirmation');
select is((t.link('l1') -> 'receipt' ->> 'number')::int, 5, 'the link shows the new receipt number');
select is(public.confirm_balance(t.token('l1'), 300000, 30), 'confirmed', 'confirmed again for the new receipt');

-- ---------------------------------------------------------------- limits and append-only
reset role;
insert into balance_confirmations (org_id, job_id, document_id, amount_paisa, pay_days, pay_by)
select t.org('orgA'), t.org('j2'), null, 1, 7, t.today() + 7 from generate_series(1, 5);
do $$ begin perform t.anon(); end $$;
select is(public.confirm_balance(t.token('l2'), 200000, 7), 'too_many', 'at most 5 new confirmations per job per day');
reset role;
select throws_ok($$update public.balance_confirmations set amount_paisa = 1$$, 'P0001', 'append_only', 'confirmations are never changed');
select is((select count(*)::int from audit_log where org_id = t.org('orgA') and entity = 'balance_confirmations'), 3, 'each confirmation on the link is in the audit log');
select ok((select bool_and(position('98000000' in diff::text) = 0) from audit_log where entity = 'balance_confirmations'), 'no phone numbers in the audit log');
-- Sita confirmed her brake job 20 days ago and promised to pay by yesterday.
insert into balance_confirmations (org_id, job_id, document_id, amount_paisa, pay_days, pay_by, confirmed_at)
select t.org('orgA'), j.id, j.receipt_doc_id, 50000, 15, t.today() - 1, now() - interval '20 days' from jobs j where j.id = t.org('j3');

-- ---------------------------------------------------------------- due list and ageing
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
select is(t.due('Sita')::text, row(250000::bigint, 50000::bigint, 1, t.today() - 1, true)::text, 'Sita: Rs 500 confirmed, pay-by date passed, one job not confirmed');
select is((select count(*)::int from public.dues_ageing(t.org('orgA'))), 4, 'ageing always has four groups');
select is(t.age('0_30')::text, row(2, 2, 500000::bigint, 300000::bigint)::text, '0–30 days: Ram Rs 3,000 (confirmed) + Sita Rs 2,000');
select is(t.age('31_60')::text, row(1, 1, 50000::bigint, 50000::bigint)::text, '31–60 days: Sita''s brake job, confirmed');
select is(t.age('61_90')::text, row(0, 0, 0::bigint, 0::bigint)::text, '61–90 days: nothing');
select is(t.age('90_plus')::text, row(1, 1, 10000::bigint, 0::bigint)::text, 'more than 90 days: Ram''s wash, not confirmed');

-- ---------------------------------------------------------------- report
insert into payments (org_id, job_id, amount_paisa, method) values (t.org('orgA'), t.org('j3'), 20000, 'qr');
select is((t.rep(t.today(), t.today()) -> 'money' ->> 'total_paisa')::bigint, 170000::bigint, 'money today: Rs 1,500 cash + Rs 200 QR (the voided payment is left out)');
select is((t.rep(t.today(), t.today()) -> 'udharo' ->> 'collected_paisa')::bigint, 20000::bigint, 'udharo collected: only payments for jobs delivered on an earlier day');
select is(t.rep(t.today(), t.today()) -> 'billed' ->> 'labour_paisa', '550000', 'labour billed today (jobs delivered today)');
select is(t.rep(t.today(), t.today()) -> 'billed' ->> 'parts_paisa', '100000', 'parts billed today');
select is((t.rep(t.today(), t.today()) -> 'jobs' ->> 'delivered')::int, 2, 'jobs delivered today');
select is((t.rep(t.today(), t.today()) -> 'jobs' ->> 'new')::int, 3, 'jobs received today (not the back-dated ones)');
select is((t.rep(t.today(), t.today()) -> 'udharo' ->> 'new_paisa')::bigint, 500000::bigint, 'new udharo: unpaid at the end of the delivery day');
select is(lower(t.rep(t.today(), t.today()) -> 'top_services' -> 'by_count' -> 0 ->> 'label'), 'full service', 'top service: "Full  service" and "full service" count as one');
select is((t.rep(t.today(), t.today()) -> 'top_services' -> 'by_count' -> 0 ->> 'times')::int, 2, 'done twice');
select is(jsonb_array_length(t.rep(t.today(), t.today()) -> 'udharo' -> 'now'), 4, 'the report has udharo by age');
select is(t.rep((select (delivered_at at time zone 'Asia/Kathmandu')::date from jobs where id = t.org('j3')), (select (delivered_at at time zone 'Asia/Kathmandu')::date from jobs where id = t.org('j3'))) -> 'billed', jsonb_build_object('delivered_jobs', 1, 'total_paisa', 50000, 'discount_paisa', 0, 'labour_paisa', 50000, 'parts_paisa', 0, 'other_paisa', 0, 'avg_days_to_deliver', 1.0, 'new_udharo_paisa', 50000), 'an older day: the brake job, delivered after 1 day, fully on udharo');
select throws_ok($$select t.rep(t.today(), t.today() - 1)$$, 'P0001', 'invalid_period', 'the end cannot be before the start');
select throws_ok($$select t.rep(t.today() - 366, t.today())$$, 'P0001', 'invalid_period', 'at most 366 days');

-- ---------------------------------------------------------------- who may see what
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000c1'); end $$;
select throws_ok($$select t.rep(t.today(), t.today())$$, '42501', null, 'a mechanic cannot see reports');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000d1'); end $$;
select is((t.rep(t.today(), t.today()) -> 'money' ->> 'total_paisa')::bigint, 170000::bigint, 'a cashier can');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b1'); end $$;
select throws_ok($$select public.garage_report(t.org('orgA'), t.today(), t.today())$$, '42501', null, 'garage B cannot see A''s report');
select is((select count(*)::int from balance_confirmations), 0, 'garage B cannot see A''s confirmations');
select is((select count(*)::int from public.list_dues(t.org('orgA'))) + (select sum(due_paisa)::int from public.dues_ageing(t.org('orgA'))), 0, 'garage B gets no udharo of A');
do $$ begin perform t.anon(); end $$;
select throws_ok($$select * from public.list_dues(t.org('orgA'))$$, '42501', null, 'anonymous users cannot call the due list');

-- ---------------------------------------------------------------- the receipt link stays open while udharo is unpaid (up to 180 days)
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
insert into t.tok select 'l4', public.share_job_link(t.org('j4'));
insert into t.tok select 'l3', public.share_job_link(t.org('j3'));
do $$ begin perform t.anon(); end $$;
select ok(t.link('l4') is not null, 'delivered 100 days ago, still unpaid: the receipt link opens');
select is(public.confirm_balance(t.token('l4'), 10000, 7), 'confirmed', 'the customer can confirm the old udharo');
select ok(t.link('l3') is not null, 'delivered 45 days ago, part paid: the link opens');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
insert into payments (org_id, job_id, amount_paisa, method) values (t.org('orgA'), t.org('j4'), 10000, 'cash');
select public.stop_sharing_job(t.org('j3'));
do $$ begin perform t.anon(); end $$;
select ok(t.link('l4') is null, 'paid off, more than 30 days after delivery: the link closes');
select throws_ok($$select public.confirm_balance(t.token('l4'), 10000, 7)$$, 'P0001', 'invalid_link', 'a closed link cannot confirm');
select ok(t.link('l3') is null, 'stopped sharing: closed even with udharo');
reset role;
alter table jobs disable trigger user;
update jobs set created_at = now() - interval '182 days', delivered_at = now() - interval '181 days' where id = t.org('j3');
alter table jobs enable trigger user;
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
insert into t.tok select 'l3b', public.share_job_link(t.org('j3'));
do $$ begin perform t.anon(); end $$;
select ok(t.link('l3b') is null, 'more than 180 days after delivery: closed even with udharo');

select * from finish();
rollback;
