-- Step 4 Part A tests: payments, balance, udharo, void, mechanics setting, security.
-- Everything is rolled back at the end, so it leaves no data behind.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(30);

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
grant execute on all functions in schema t to authenticated, anon;

insert into auth.users (id, phone, phone_confirmed_at, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', '9779800000001', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', '9779800000002', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c1', '9779800000003', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000d1', '9779800000004', now(), 'authenticated', 'authenticated');

do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b1'); end $$;
insert into t.ids select 'orgB', public.create_garage('Bishnu Workshop', '+9779800000002');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
insert into t.ids select 'orgA', public.create_garage('Ganesh Auto', '+9779800000001');
do $$ begin
  perform public.invite_member(t.org('orgA'), '+9779800000003', 'mechanic');
  perform public.invite_member(t.org('orgA'), '+9779800000004', 'cashier');
end $$;
insert into t.ids select 'v1', asset_id from public.add_vehicle(t.org('orgA'), 'ba 86 pa 4567', '{"kind":"two_wheeler","fuel":"petrol"}', '+9779800000011', 'Ram', false);
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
  select t.org('orgA'), a.id, a.customer_id, 'Servicing' from assets a where a.id = t.org('v1') returning id)
insert into t.ids select 'j1', id from j;
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
  select t.org('orgA'), a.id, a.customer_id, 'Brakes' from assets a where a.id = t.org('v1') returning id)
insert into t.ids select 'j2', id from j;
insert into job_lines (job_id, org_id, kind, description, qty, unit_price_paisa) values
  (t.org('j1'), t.org('orgA'), 'part', 'Engine oil', 1, 100000),
  (t.org('j2'), t.org('orgA'), 'part', 'Brake shoe', 1, 50000);
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000c1'); perform public.accept_invites(); end $$;
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000d1'); perform public.accept_invites(); end $$;

-- ---------------------------------------------------------------- owner records payments
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
select is((select balance_paisa from jobs where id = t.org('j1')), 100000::bigint, 'balance starts at the total');
select lives_ok($$insert into payments (org_id, job_id, amount_paisa, method) values (t.org('orgA'), t.org('j1'), 40000, 'cash')$$,
  'owner records a part payment');
select is((select paid_paisa from jobs where id = t.org('j1')), 40000::bigint, 'paid is updated by the server');
select is((select balance_paisa from jobs where id = t.org('j1')), 60000::bigint, 'balance is updated by the server');
select is((select customer_id from payments where job_id = t.org('j1')), (select customer_id from jobs where id = t.org('j1')), 'payment is linked to the job''s customer');
select throws_ok($$insert into payments (org_id, job_id, amount_paisa, method) values (t.org('orgA'), t.org('j1'), 60001, 'cash')$$,
  'P0001', 'amount_over_balance', 'paying more than the balance is refused');
select throws_ok($$insert into payments (org_id, job_id, amount_paisa, method) values (t.org('orgA'), t.org('j1'), 0, 'cash')$$,
  '23514', null, 'a zero payment is refused');
select throws_ok($$insert into payments (org_id, job_id, amount_paisa, method) values (t.org('orgA'), t.org('j1'), 100, 'card')$$,
  '23514', null, 'unknown payment methods are refused');
select throws_ok($$update jobs set paid_paisa = 100000 where id = t.org('j1')$$, '42501', null, 'the app cannot set paid amounts');
select throws_ok($$insert into payments (org_id, job_id, customer_id, amount_paisa, method) values (t.org('orgA'), t.org('j1'), t.org('j1'), 100, 'cash')$$,
  '42501', null, 'the app cannot choose the customer of a payment');
select throws_ok($$delete from payments where job_id = t.org('j1')$$, '42501', null, 'payments can never be deleted');

-- ---------------------------------------------------------------- roles and the mechanics setting
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000d1'); end $$;
select lives_ok($$insert into payments (org_id, job_id, amount_paisa, method) values (t.org('orgA'), t.org('j1'), 10000, 'qr')$$,
  'cashier records a payment');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000c1'); end $$;
select throws_ok($$insert into payments (org_id, job_id, amount_paisa, method) values (t.org('orgA'), t.org('j1'), 1000, 'cash')$$,
  '42501', 'forbidden', 'mechanics cannot record payments by default');
update organizations set mechanics_take_payments = true where id = t.org('orgA');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
select is((select mechanics_take_payments from organizations where id = t.org('orgA')), false, 'a mechanic cannot switch the setting on');
update organizations set mechanics_take_payments = true where id = t.org('orgA');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000c1'); end $$;
select lives_ok($$insert into payments (org_id, job_id, amount_paisa, method) values (t.org('orgA'), t.org('j1'), 1000, 'cash')$$,
  'mechanics can record payments once the owner allows it');
select throws_ok($$select public.void_payment((select id from payments where amount_paisa = 1000), 'mistake')$$,
  '42501', 'forbidden', 'mechanics cannot void payments');

-- ---------------------------------------------------------------- void, delivery with udharo, dues
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
select throws_ok($$select public.void_payment((select id from payments where amount_paisa = 1000), ' ')$$,
  'P0001', 'void_reason_required', 'voiding needs a reason');
select lives_ok($$select public.void_payment((select id from payments where amount_paisa = 1000), 'entered twice')$$, 'owner voids a wrong payment');
select is((select balance_paisa from jobs where id = t.org('j1')), 50000::bigint, 'a voided payment no longer counts');
select throws_ok($$select public.void_payment((select id from payments where amount_paisa = 1000), 'again')$$,
  'P0001', 'already_voided', 'a payment can only be voided once');
update jobs set status = 'delivered' where id = t.org('j1');
select lives_ok($$insert into payments (org_id, job_id, amount_paisa, method) values (t.org('orgA'), t.org('j1'), 20000, 'bank')$$,
  'udharo can be paid after delivery');
select is((select (due_paisa, jobs_count) from public.list_dues(t.org('orgA'))), (30000::bigint, 1), 'the due list shows the unpaid amount');
select is((select due_paisa from public.dues_total(t.org('orgA'))), 30000::bigint, 'the due total matches');
insert into payments (org_id, job_id, amount_paisa, method) values (t.org('orgA'), t.org('j2'), 50000, 'cash');
select throws_ok($$update jobs set status = 'cancelled' where id = t.org('j2')$$,
  'P0001', 'void_payments_first', 'a job with payments cannot be cancelled before voiding them');
select ok((select count(*) from audit_log where entity = 'payments') >= 6, 'payments and voids are audited');

-- ---------------------------------------------------------------- garage B and anonymous
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b1'); end $$;
select is((select count(*)::int from payments), 0, 'B cannot see A''s payments');
select is((select count(*)::int from public.list_dues(t.org('orgA'))), 0, 'B sees nothing in A''s due list');
select throws_ok($$insert into payments (org_id, job_id, amount_paisa, method) values (t.org('orgB'), t.org('j1'), 100, 'cash')$$,
  'P0002', 'not_found', 'B cannot record payments on A''s jobs');
reset role;
do $$ begin
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
end $$;
select throws_ok($$select count(*) from payments$$, '42501', null, 'anonymous users cannot read payments');
select throws_ok($$select * from public.list_dues(gen_random_uuid())$$, '42501', null, 'anonymous users cannot read dues');

select * from finish();
rollback;
