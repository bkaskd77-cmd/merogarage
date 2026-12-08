-- Parts desk Part B1 (migration 032): seller book details, purchases, payments to sellers and seller dues.
-- Money is for owner, manager and cashier only; cancelling needs owner/manager and a reason; nothing crosses garages.
-- Everything is rolled back at the end, so it leaves no data behind.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(31);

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
create function t.today() returns date language sql stable as $$ select (now() at time zone 'Asia/Kathmandu')::date $$;
grant execute on all functions in schema t to authenticated;

insert into auth.users (id, phone, phone_confirmed_at, aud, role) values
  ('00000000-0000-0000-0000-0000000000a5', '9779800000086', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c5', '9779800000087', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000d5', '9779800000088', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b5', '9779800000089', now(), 'authenticated', 'authenticated');

-- garage B: its owner only
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b5'); end $$;
insert into t.ids select 'orgB', public.create_garage('Bishnu Workshop', '+9779800000002');

-- garage A: owner, cashier (c5), mechanic (d5); one job with three parts; two sellers
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a5'); end $$;
insert into t.ids select 'orgA', public.create_garage('Ganesh Auto', '+9779800000001');
do $$ begin
  perform public.invite_member(t.id('orgA'), '+9779800000087', 'cashier');
  perform public.invite_member(t.id('orgA'), '+9779800000088', 'mechanic');
end $$;
insert into t.ids select 'v1', asset_id from public.add_vehicle(t.id('orgA'), 'ba 86 pa 4567', '{"kind":"two_wheeler","fuel":"petrol"}', '+9779800000011', 'Ram', false);
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
  select t.id('orgA'), a.id, a.customer_id, 'Clutch' from assets a where a.id = t.id('v1') returning id)
insert into t.ids select 'j1', id from j;
with p as (insert into part_requests (org_id, job_id, name) values (t.id('orgA'), t.id('j1'), 'Clutch plate') returning id) insert into t.ids select 'p1', id from p;
with p as (insert into part_requests (org_id, job_id, name) values (t.id('orgA'), t.id('j1'), 'Brake shoe') returning id) insert into t.ids select 'p2', id from p;
with p as (insert into part_requests (org_id, job_id, name) values (t.id('orgA'), t.id('j1'), 'Chain set') returning id) insert into t.ids select 'p3', id from p;
update part_requests set status = 'ordered', expected_on = t.today() + 1 where id in (t.id('p1'), t.id('p3'));
insert into t.ids select 'teku', public.save_part_seller(t.id('orgA'), 'Teku Auto');
insert into t.ids select 'kali', public.save_part_seller(t.id('orgA'), 'Kalimati Parts');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000c5'); perform public.accept_invites(); end $$;
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000d5'); perform public.accept_invites(); end $$;

-- ---------------------------------------------------------------- seller book (any staff, no money)
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000d5'); end $$;
select lives_ok($$select public.update_part_seller(t.id('teku'), 'Teku Auto', '+9779801234567', ' Teku ', 'Honda parts', array['two_wheeler', 'ev'])$$,
  'a mechanic may correct a seller');
select is((select row(phone, area, notes, sells)::text from part_sellers where id = t.id('teku')),
  row('+9779801234567', 'Teku', 'Honda parts', array['two_wheeler', 'ev'])::text, 'phone, area, notes and what they sell are saved');
select throws_ok($$select public.update_part_seller(t.id('teku'), 'Teku Auto', '9801234567', null, null, null)$$, 'P0001', 'seller_invalid',
  'a phone only in +977 form (the app adds it)');
select throws_ok($$select public.update_part_seller(t.id('teku'), 'kalimati parts', null, null, null, null)$$, 'P0001', 'seller_exists',
  'two sellers cannot share a name');
select throws_ok($$select public.update_part_seller(t.id('teku'), 'Teku Auto', null, null, null, array['boat'])$$, 'P0001', 'seller_invalid',
  'only two-wheeler, car or EV');

-- ---------------------------------------------------------------- purchases: who may record them
select throws_ok($$insert into part_purchases (org_id, seller_id, part_id, description, cost_paisa) values (t.id('orgA'), t.id('teku'), t.id('p1'), 'Clutch plate', 120000)$$,
  '42501', null, 'a mechanic cannot record what was paid');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000c5'); end $$;
with p as (insert into part_purchases (org_id, seller_id, part_id, description, cost_paisa, bought_on)
  values (t.id('orgA'), t.id('teku'), t.id('p1'), ' Clutch plate ', 120000, null) returning id)
insert into t.ids select 'buy1', id from p;
select is((select row(job_id, description, bought_on, created_by)::text from part_purchases where id = t.id('buy1')),
  row(t.id('j1'), 'Clutch plate', t.today(), '00000000-0000-0000-0000-0000000000c5'::uuid)::text, 'the cashier records a purchase: job from the part, today, who');
select throws_ok($$insert into part_purchases (org_id, seller_id, part_id, description, cost_paisa) values (t.id('orgA'), t.id('teku'), t.id('p1'), 'Again', 1000)$$,
  '23505', null, 'one purchase per part');
select throws_ok($$insert into part_purchases (org_id, seller_id, part_id, description, cost_paisa) values (t.id('orgA'), t.id('teku'), t.id('p2'), 'Brake shoe', 1000)$$,
  'P0001', 'parts_invalid', 'a cost only for a part that is ordered or arrived');
select throws_ok($$insert into part_purchases (org_id, seller_id, description, cost_paisa, bought_on) values (t.id('orgA'), t.id('teku'), 'Oil', 1000, t.today() + 1)$$,
  'P0001', 'purchase_date_invalid', 'never in the future');
select throws_ok($$insert into part_purchases (org_id, seller_id, description, cost_paisa, bought_on) values (t.id('orgA'), t.id('teku'), 'Oil', 1000, t.today() - 61)$$,
  'P0001', 'purchase_date_invalid', 'at most 60 days back');
select throws_ok($$insert into part_purchases (org_id, seller_id, description, cost_paisa, paid_now_paisa) values (t.id('orgA'), t.id('teku'), 'Oil', 1000, 1000)$$,
  '23514', null, 'paid now needs cash, QR or bank');
insert into part_purchases (org_id, seller_id, description, cost_paisa, bought_on) values (t.id('orgA'), t.id('teku'), 'Engine oil 10 L', 50000, t.today() - 2);
insert into part_purchases (org_id, seller_id, description, cost_paisa, paid_now_paisa, method) values (t.id('orgA'), t.id('kali'), 'Spark plug', 30000, 30000, 'cash');

-- ---------------------------------------------------------------- dues
select is((select row(name, due_paisa, oldest_unpaid_on)::text from public.list_seller_dues(t.id('orgA'))),
  row('Teku Auto', 170000::bigint, t.today() - 2)::text, 'dues: only sellers owed; paid-in-full purchases owe nothing; since the oldest unpaid');
with p as (insert into seller_payments (org_id, seller_id, amount_paisa, method) values (t.id('orgA'), t.id('teku'), 60000, 'qr') returning id)
insert into t.ids select 'pay1', id from p;
select is((select row(due_paisa, oldest_unpaid_on)::text from public.list_seller_dues(t.id('orgA'))),
  row(110000::bigint, t.today())::text, 'a payment clears the oldest purchase first');
select throws_ok($$insert into seller_payments (org_id, seller_id, amount_paisa, method) values (t.id('orgA'), t.id('teku'), 110001, 'cash')$$,
  'P0001', 'amount_over_due', 'never pay more than is owed');
select throws_ok($$insert into seller_payments (org_id, seller_id, amount_paisa, method) values (t.id('orgA'), t.id('kali'), 100, 'cash')$$,
  'P0001', 'amount_over_due', 'nothing to pay a seller owed nothing');
select is((select row(sellers, due_paisa)::text from public.seller_dues_total(t.id('orgA'))), row(1, 110000::bigint)::text, 'total owed to sellers');
select is(public.seller_balance(t.id('teku')), 110000::bigint, 'one seller''s balance');
select is((select count(*)::int from public.seller_ledger(t.id('teku'))), 3, 'the seller''s list: two purchases and one payment');

-- ---------------------------------------------------------------- cancelling
select throws_ok($$select public.void_seller_entry('payment', t.id('pay1'), 'Wrong amount')$$, '42501', 'forbidden', 'a cashier cannot cancel');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a5'); end $$;
select throws_ok($$select public.void_seller_entry('payment', t.id('pay1'), ' ')$$, 'P0001', 'void_reason_required', 'cancelling needs a reason');
select lives_ok($$select public.void_seller_entry('payment', t.id('pay1'), 'Wrong amount')$$, 'the owner cancels a payment with a reason');
select is(public.seller_balance(t.id('teku')), 170000::bigint, 'a cancelled payment no longer counts');
select throws_ok($$select public.void_seller_entry('payment', t.id('pay1'), 'Again')$$, 'P0001', 'already_voided', 'cancelled once only');
select throws_ok($$update part_purchases set cost_paisa = 1 where id = t.id('buy1')$$, '42501', null, 'a cost is never edited (cancel and record again)');

-- ---------------------------------------------------------------- a deleted part keeps its purchase
select lives_ok($$insert into part_purchases (org_id, seller_id, part_id, description, cost_paisa) values (t.id('orgA'), t.id('kali'), t.id('p3'), 'Chain set', 90000)$$,
  'a cost for an ordered part');
update part_requests set status = 'to_get' where id = t.id('p3');
delete from part_requests where id = t.id('p3');
select is((select count(*)::int from part_purchases where description = 'Chain set' and part_id is null), 1, 'deleting the part keeps what was paid');

-- ---------------------------------------------------------------- mechanics and other garages see no money
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000d5'); end $$;
select is((select count(*)::int from part_purchases) + (select count(*)::int from seller_payments) + (select count(*)::int from public.list_seller_dues(t.id('orgA'))),
  0, 'a mechanic sees no purchases, payments or dues');
select is(public.seller_balance(t.id('teku')), 0::bigint, 'a mechanic sees no balance');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b5'); end $$;
select is((select count(*)::int from part_purchases) + (select count(*)::int from public.seller_ledger(t.id('teku'))), 0, 'garage B sees none of garage A''s money');
select throws_ok($$insert into seller_payments (org_id, seller_id, amount_paisa, method) values (t.id('orgA'), t.id('teku'), 100, 'cash')$$,
  '42501', null, 'garage B cannot record payments for garage A');

select * from finish();
rollback;
