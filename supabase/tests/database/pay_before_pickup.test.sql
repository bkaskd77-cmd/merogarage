-- Pay before pickup (migration 034): the garage's own pay details on the link page, the customer's "I have paid"
-- claim (never a payment), and the garage's answer (received records the payment; not received changes nothing).
-- Everything is rolled back at the end, so it leaves no data behind.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(36);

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
create function t.link(p_key text) returns jsonb language sql stable as $$ select public.get_job_by_token(t.token(p_key)) $$;
create function t.claim(p_job text) returns uuid language sql stable as $$
  select c.id from public.payment_claims c where c.job_id = t.id(p_job) order by c.claimed_at desc limit 1 $$;
grant execute on all functions in schema t to authenticated, anon;

insert into auth.users (id, phone, phone_confirmed_at, aud, role) values
  ('00000000-0000-0000-0000-0000000000a7', '9779800000095', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c7', '9779800000096', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000d7', '9779800000097', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b7', '9779800000098', now(), 'authenticated', 'authenticated');

-- garage B (another garage)
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b7'); end $$;
insert into t.ids select 'orgB', public.create_garage('Bishnu Workshop', '+9779800000002');

-- garage A: owner, mechanic, cashier. j1 delivered (owes Rs 3,000), j2 ready (Rs 2,000), j3 just received.
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a7'); end $$;
insert into t.ids select 'orgA', public.create_garage('Ganesh Auto', '+9779800000001');
do $$ begin
  perform public.invite_member(t.id('orgA'), '+9779800000096', 'mechanic');
  perform public.invite_member(t.id('orgA'), '+9779800000097', 'cashier');
end $$;
insert into t.ids select 'v1', asset_id from public.add_vehicle(t.id('orgA'), 'ba 88 pa 1', '{"kind":"two_wheeler","fuel":"petrol"}', '+9779800000011', 'Ram', false);
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
  select t.id('orgA'), a.id, a.customer_id, 'Servicing' from assets a where a.id = t.id('v1') returning id)
insert into t.ids select 'j1', id from j;
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
  select t.id('orgA'), a.id, a.customer_id, 'Brakes' from assets a where a.id = t.id('v1') returning id)
insert into t.ids select 'j2', id from j;
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
  select t.id('orgA'), a.id, a.customer_id, 'Noise' from assets a where a.id = t.id('v1') returning id)
insert into t.ids select 'j3', id from j;
insert into job_lines (job_id, org_id, kind, description, qty, unit_price_paisa) values
  (t.id('j1'), t.id('orgA'), 'labour', 'Full service', 1, 300000),
  (t.id('j2'), t.id('orgA'), 'labour', 'Brake fix', 1, 200000),
  (t.id('j3'), t.id('orgA'), 'labour', 'Check', 1, 50000);
update jobs set status = 'delivered' where id = t.id('j1');
update jobs set status = 'ready' where id = t.id('j2');
insert into t.tok select 'l1', public.share_job_link(t.id('j1'));
insert into t.tok select 'l2', public.share_job_link(t.id('j2'));
insert into t.tok select 'l3', public.share_job_link(t.id('j3'));
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000c7'); perform public.accept_invites(); end $$;
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000d7'); perform public.accept_invites(); end $$;

-- ---------------------------------------------------------------- pay details: owner only
do $$ begin perform t.anon(); end $$;
select is(public.claim_payment(t.token('l1'), 300000, 'esewa'), 'not_due', 'no pay details saved: nothing to claim');
select is(t.link('l1')->>'pay_to', null, 'no pay details: the link page shows none');

do $$ begin perform t.login('00000000-0000-0000-0000-0000000000d7'); end $$;
select throws_ok($$select public.set_pay_details(t.id('orgA'), '9801234567', null, null, null, null, null)$$,
  '42501', 'forbidden', 'a cashier cannot change where customers pay');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000c7'); end $$;
select throws_ok($$select public.set_pay_details(t.id('orgA'), '9801234567', null, null, null, null, null)$$,
  '42501', 'forbidden', 'a mechanic cannot either');

do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a7'); end $$;
select throws_ok($$select public.set_pay_details(t.id('orgA'), null, null, 'NIC Asia', 'Ganesh Auto', null, null)$$,
  'P0001', 'pay_details_invalid', 'a bank needs an account number');
select throws_ok($$select public.set_pay_details(t.id('orgA'), null, null, 'NIC Asia', 'Ganesh Auto', '12<script>', null)$$,
  'P0001', 'pay_details_invalid', 'an account number has only letters, digits, spaces and dashes');
select lives_ok($$select public.set_pay_details(t.id('orgA'), ' 9801234567 ', '', 'NIC Asia', 'Ganesh Auto', '0123 4567 8901', 'Write the plate number')$$,
  'the owner saves eSewa and a bank account');
select is((select row(esewa_id, khalti_id, bank_account_number)::text from org_pay_details where org_id = t.id('orgA')),
  row('9801234567', null::text, '0123 4567 8901')::text, 'values are trimmed; empty means not set');
select ok(exists (select 1 from audit_log where entity = 'org_pay_details' and entity_id = t.id('orgA'))
  and not exists (select 1 from audit_log where entity = 'org_pay_details' and diff::text like '%9801234567%'),
  'the change is audited without the numbers');

-- ---------------------------------------------------------------- the link page and the customer's claim
do $$ begin perform t.anon(); end $$;
select is(t.link('l1')->'pay_to'->>'esewa', '9801234567', 'a delivered job with money open shows the garage''s eSewa');
select ok(not (t.link('l1')->'pay_to' ? 'khalti'), 'details the garage did not set are left out');
select is(t.link('l3')->>'pay_to', null, 'a job still being worked on shows no pay details');
select is(public.claim_payment(t.token('l3'), 50000, 'esewa'), 'not_due', 'and cannot be claimed');
select is(public.claim_payment(t.token('l1'), 300000, 'khalti'), 'not_due', 'a method the garage did not set is refused');
select is(public.claim_payment(t.token('l1'), 300001, 'esewa'), 'amount', 'more than the balance is refused');
select throws_ok($$select public.claim_payment(t.token('l1'), 300000, 'cash')$$, 'P0001', 'invalid_method', 'only eSewa, Khalti or bank');
select throws_ok($$select public.claim_payment('not-a-token', 300000, 'esewa')$$, 'P0001', 'invalid_link', 'a wrong link is refused');
select is(public.claim_payment(t.token('l1'), 300000, 'esewa'), 'claimed', 'the customer says: paid Rs 3,000 by eSewa');
select is(public.claim_payment(t.token('l1'), 300000, 'bank'), 'already', 'one open claim per job');
select is(t.link('l1')->'claim'->>'status', 'pending', 'the link page shows the claim waiting for the garage');
select throws_ok($$select count(*) from payment_claims$$, '42501', null, 'the public key cannot read claims');

-- ---------------------------------------------------------------- other garages and staff without payment rights
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b7'); end $$;
select is((select count(*) from payment_claims)::int + (select count(*) from org_pay_details)::int, 0, 'another garage sees no claims or pay details');
select throws_ok(format('select public.resolve_payment_claim(%L, true, 300000, %L)', t.claim('j1'), 'qr'),
  'P0002', 'not_found', 'another garage cannot answer the claim');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000c7'); end $$;
select throws_ok(format('select public.resolve_payment_claim(%L, true, 300000, %L)', t.claim('j1'), 'qr'),
  '42501', 'forbidden', 'a mechanic without payment rights cannot answer');

-- ---------------------------------------------------------------- the garage answers
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a7'); end $$;
select is((select balance_paisa from jobs where id = t.id('j1')), 300000::bigint, 'a claim changes no balance');
select is((select count(*) from public.list_payment_claims(t.id('orgA')))::int, 1, 'the garage sees one claim to check');

do $$ begin perform t.login('00000000-0000-0000-0000-0000000000d7'); end $$;
select lives_ok(format('select public.resolve_payment_claim(%L, true, 250000, %L, %L)', t.claim('j1'), 'qr', 'eSewa'),
  'the cashier checks eSewa: Rs 2,500 came in, and records it');
select is((select balance_paisa from jobs where id = t.id('j1')), 50000::bigint, 'only now the balance goes down');
select ok((select status = 'received' and payment_id is not null from payment_claims where id = t.claim('j1')), 'the claim is linked to the payment');
select throws_ok(format('select public.resolve_payment_claim(%L, false)', t.claim('j1')), 'P0001', 'claim_resolved', 'an answered claim cannot be answered again');

-- j2 (ready): not received; then too many claims in a day
do $$ begin perform t.anon(); end $$;
select is(public.claim_payment(t.token('l2'), 200000, 'bank'), 'claimed', 'a ready job can be paid before pickup');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a7'); end $$;
select throws_ok(format('select public.resolve_payment_claim(%L, true, 999999, %L)', t.claim('j2'), 'bank'),
  'P0001', 'amount_over_balance', 'the garage cannot record more than the balance');
select lives_ok(format('select public.resolve_payment_claim(%L, false)', t.claim('j2')), 'the owner did not find the money');
select is(row((select balance_paisa from jobs where id = t.id('j2')), t.link('l2')->'claim'->>'status')::text,
  row(200000::bigint, 'not_received')::text, 'nothing is recorded; the link page tells the customer');

reset role;
insert into payment_claims (org_id, job_id, amount_paisa, method, status)
  select t.id('orgA'), t.id('j2'), 200000, 'bank', 'not_received' from generate_series(1, 4);
do $$ begin perform t.anon(); end $$;
select is(public.claim_payment(t.token('l2'), 200000, 'bank'), 'too_many', 'at most 5 claims per job per day');

-- the owner removes the details: the link page shows none
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a7'); end $$;
select public.set_pay_details(t.id('orgA'), '', ' ', '', '', '', '');
do $$ begin perform t.anon(); end $$;
select is(t.link('l2')->>'pay_to', null, 'all empty removes the pay details');

select * from finish();
rollback;
