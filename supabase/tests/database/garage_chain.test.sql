-- End to end: one garage visit with the same calls the app makes, from a new vehicle to udharo paid off.
-- Each feature has its own test; this one checks that they hand the right data to each other.
-- Everything is rolled back at the end, so it leaves no data behind.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(41);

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
create function t.job() returns public.jobs language sql stable as $$ select * from public.jobs where id = t.id('job') $$;
grant execute on all functions in schema t to authenticated, anon;

insert into auth.users (id, phone, phone_confirmed_at, aud, role) values
  ('00000000-0000-0000-0000-0000000000e1', '9779800000176', now(), 'authenticated', 'authenticated'), -- owner
  ('00000000-0000-0000-0000-0000000000e2', '9779800000177', now(), 'authenticated', 'authenticated'), -- mechanic
  ('00000000-0000-0000-0000-0000000000e3', '9779800000179', now(), 'authenticated', 'authenticated'); -- another garage
insert into t.ids values
  ('owner', '00000000-0000-0000-0000-0000000000e1'), ('mech', '00000000-0000-0000-0000-0000000000e2'),
  ('other', '00000000-0000-0000-0000-0000000000e3'),
  ('job', '0e0e0e0e-0000-4000-8000-000000000001'),       -- ids made on the phone, as the app does
  ('labour', '0e0e0e0e-0000-4000-8000-000000000002'), ('part', '0e0e0e0e-0000-4000-8000-000000000003');

-- ---------------------------------------------------------------- 1. the owner opens a garage, a mechanic joins
do $$ begin perform t.login(t.id('owner')); end $$;
insert into t.ids select 'org', public.create_garage('Chain Test Auto', '+9779800000176');
do $$ begin perform public.invite_member(t.id('org'), '+9779800000177', 'mechanic'); end $$;
do $$ begin perform t.login(t.id('mech')); perform public.accept_invites(); end $$;
select is((select role::text from members where org_id = t.id('org') and user_id = t.id('mech')), 'mechanic', '1. the mechanic joined the garage');

-- ---------------------------------------------------------------- 2. the mechanic adds the vehicle and opens a job
insert into t.ids (k, v) select 'veh', asset_id from public.add_vehicle(t.id('org'), 'ba 12 pa 3456', '{"kind":"two_wheeler","fuel":"petrol"}', '+9779800000178', 'Sita Test', true);
insert into t.ids (k, v) select 'cust', customer_id from assets where id = t.id('veh');
select ok(t.id('cust') is not null, '2. the vehicle has its customer');
select is((select count(*)::int from consents where customer_id = t.id('cust') and scope = 'reminders' and revoked_at is null), 1, '2. the customer agreed to reminders');
select is(public.sync_create_job(t.id('job'), t.id('org'), t.id('veh'), 'Servicing and brake noise', 12000), t.id('job'), '2. the job is made with the phone''s id');
select is(public.sync_create_job(t.id('job'), t.id('org'), t.id('veh'), 'Servicing and brake noise', 12000), t.id('job'), '2. sent twice (bad signal): still one job');
select is((select count(*)::int from jobs where org_id = t.id('org')), 1, '2. one job only');
select is((t.job()).customer_id, t.id('cust'), '2. the job belongs to the vehicle''s customer');
select is((t.job()).status::text, 'received', '2. the job starts as received');

-- ---------------------------------------------------------------- 3. work and parts, with the shop the part came from
select lives_ok($$select public.sync_add_line(t.id('labour'), t.id('job'), 'labour', 'Full service', 1, 50000, 0)$$, '3. labour line added');
select lives_ok($$select public.sync_add_line(t.id('part'), t.id('job'), 'part', 'Brake shoe', 1, 120000, 1, 'local_seller', 'Shree Krishna Auto Parts')$$, '3. part line added with its shop');
select is((t.job()).total_paisa, 170000::bigint, '3. the job total is the two lines: Rs 1,700');
insert into t.ids (k, v) select 'seller', id from part_sellers where org_id = t.id('org') and lower(name) = 'shree krishna auto parts';
select ok(t.id('seller') is not null, '3. the shop typed on the line is now in the seller book');
insert into part_requests (org_id, job_id, line_id, name, qty) values (t.id('org'), t.id('job'), t.id('part'), 'Brake shoe', 1);
select is((select count(*)::int from part_requests where job_id = t.id('job') and line_id = t.id('part')), 1, '3. the part to get is tied to its bill line');

-- ---------------------------------------------------------------- 4. the owner buys the part from that shop on credit
do $$ begin perform t.login(t.id('owner')); end $$;
update part_requests set status = 'ordered', seller_id = t.id('seller'), expected_on = (now() at time zone 'Asia/Kathmandu')::date + 1 where job_id = t.id('job');
select is((select status::text from part_requests where job_id = t.id('job')), 'ordered', '4. the part is ordered from the shop in the book');
insert into part_purchases (org_id, seller_id, part_id, description, qty, cost_paisa, paid_now_paisa, method, bought_on)
select t.id('org'), t.id('seller'), r.id, 'Brake shoe', 1, 90000, 40000, 'cash', (now() at time zone 'Asia/Kathmandu')::date
from part_requests r where r.job_id = t.id('job');
select is(public.seller_balance(t.id('seller')), 50000::bigint, '4. the garage owes the shop Rs 500');
select is((select due_paisa from public.list_seller_dues(t.id('org')) where seller_id = t.id('seller')), 50000::bigint, '4. the shop shows in "money we owe sellers"');

-- ---------------------------------------------------------------- 5. status moves; a stale phone is refused
do $$ begin perform t.login(t.id('mech')); end $$;
select lives_ok($$select public.sync_set_status(t.id('job'), 'received', 'working')$$, '5. received -> working');
select throws_ok($$select public.sync_set_status(t.id('job'), 'received', 'ready')$$, 'P0001', 'status_changed', '5. a phone that still shows "received" cannot jump the job');
select lives_ok($$select public.sync_set_status(t.id('job'), 'working', 'ready')$$, '5. working -> ready');
select is((public.today_summary(t.id('org')) -> 'jobs' ->> 'ready')::int, 1, '5. Today shows one job ready');

-- ---------------------------------------------------------------- 6. estimate and payment
do $$ begin perform t.login(t.id('owner')); end $$;
select is((public.issue_estimate(t.id('job'))).kind::text, 'estimate', '6. the estimate is issued');
do $$ begin perform t.login(t.id('mech')); end $$;
select throws_ok($$insert into payments (org_id, job_id, amount_paisa, method) values (t.id('org'), t.id('job'), 70000, 'cash')$$, '42501', null, '6. a mechanic cannot take money unless the owner allows it');
do $$ begin perform t.login(t.id('owner')); end $$;
insert into payments (org_id, job_id, amount_paisa, method) values (t.id('org'), t.id('job'), 70000, 'cash');
select is(((t.job()).paid_paisa, (t.job()).balance_paisa), (70000::bigint, 100000::bigint), '6. Rs 700 paid, Rs 1,000 left');
select is((public.today_summary(t.id('org')) -> 'money' ->> 'cash_paisa')::bigint, 70000::bigint, '6. Today shows Rs 700 cash');

-- ---------------------------------------------------------------- 7. delivered on udharo
select lives_ok($$select public.sync_set_status(t.id('job'), 'ready', 'delivered')$$, '7. delivered with Rs 1,000 still owed');
select ok((t.job()).receipt_doc_id is not null, '7. a receipt was made at delivery');
select is((select detail from job_events where job_id = t.id('job') and kind = 'status' and status = 'delivered'),
          '{"total_paisa": 170000, "paid_paisa": 70000, "balance_paisa": 100000}'::jsonb, '7. history says: delivered, Rs 1,000 on udharo');
select is((select due_paisa from public.list_dues(t.id('org')) where customer_id = t.id('cust')), 100000::bigint, '7. the Udharo tab shows Sita owes Rs 1,000');
select is((select (customers, due_paisa) from public.dues_total(t.id('org'))), (1, 100000::bigint), '7. Udharo total: 1 customer, Rs 1,000');

-- ---------------------------------------------------------------- 8. the customer opens the link and picks the days
do $$ begin perform public.set_udharo_days(t.id('org'), '{5,20}'); end $$;
insert into t.tok select 'link', public.share_job_link(t.id('job'));
do $$ begin perform t.anon(); end $$;
select is(public.get_job_by_token(t.token('link')) -> 'pay_days', '[5, 20]'::jsonb, '8. the link offers the owner''s days');
select is(public.confirm_balance(t.token('link'), 100000, 20), 'confirmed', '8. the customer confirms: will pay within 20 days');
do $$ begin perform t.login(t.id('owner')); end $$;
select is((select (confirmed_paisa, pay_by) from public.list_dues(t.id('org')) where customer_id = t.id('cust')),
          (100000::bigint, (now() at time zone 'Asia/Kathmandu')::date + 20), '8. the Udharo tab shows it confirmed, pay by day 20');

-- ---------------------------------------------------------------- 9. the next service reminder
select is((select count(*)::int from reminders where asset_id = t.id('veh') and kind = 'service' and status = 'scheduled' and source_job_id = t.id('job')), 1,
          '9. delivery scheduled the next service reminder');
do $$ begin perform public.set_service_reminder(t.id('veh'), 3); end $$;
select is((select count(*)::int from public.list_reminders(t.id('org')) where asset_id = t.id('veh')), 1, '9. a reminder due in 3 days shows in the reminder list');

-- ---------------------------------------------------------------- 10. the rest is paid; reports add up
insert into payments (org_id, job_id, amount_paisa, method) values (t.id('org'), t.id('job'), 100000, 'qr');
select is((t.job()).balance_paisa, 0::bigint, '10. udharo paid off');
select is((select count(*)::int from public.list_dues(t.id('org'))), 0, '10. the Udharo tab is empty');
select is((public.today_summary(t.id('org')) -> 'money' ->> 'today_paisa')::bigint, 170000::bigint, '10. Today: Rs 1,700 taken in total');
select is((public.garage_report(t.id('org'), (now() at time zone 'Asia/Kathmandu')::date, (now() at time zone 'Asia/Kathmandu')::date) -> 'money' ->> 'total_paisa')::bigint,
          170000::bigint, '10. the report agrees: Rs 1,700');

-- ---------------------------------------------------------------- 11. another garage sees none of it
do $$ begin perform t.login(t.id('other')); end $$;
insert into t.ids select 'org2', public.create_garage('Other Garage', '+9779800000179');
select is((select count(*)::int from jobs where id = t.id('job')) + (select count(*)::int from customers where id = t.id('cust'))
          + (select count(*)::int from part_sellers where id = t.id('seller')) + (select count(*)::int from payments where job_id = t.id('job')), 0,
          '11. the other garage sees no job, customer, seller or payment');
select throws_ok($$select public.today_summary(t.id('org'))$$, '42501', null, '11. nor the first garage''s Today numbers');
select is((select count(*)::int from public.list_dues(t.id('org'))), 0, '11. nor its udharo');

select * from finish();
rollback;
