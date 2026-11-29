-- Step 4 Part B tests: receipt numbers and the receipt on the private link.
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
create function t.org(p_key text) returns uuid language sql stable as $$ select v from t.ids where k = p_key $$;
create function t.token(p_key text) returns text language sql stable as $$ select v from t.tok where k = p_key $$;
grant execute on all functions in schema t to authenticated, anon;

insert into auth.users (id, phone, phone_confirmed_at, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', '9779800000001', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', '9779800000002', now(), 'authenticated', 'authenticated');

-- garage B delivers one job first, so numbers are per garage
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b1'); end $$;
insert into t.ids select 'orgB', public.create_garage('Bishnu Workshop', '+9779800000002');
insert into t.ids select 'vB', asset_id from public.add_vehicle(t.org('orgB'), 'ba 2 pa 2', '{"kind":"two_wheeler","fuel":"petrol"}', '+9779800000022', 'Hari', false);
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
  select t.org('orgB'), a.id, a.customer_id, 'x' from assets a where a.id = t.org('vB') returning id)
insert into t.ids select 'jB', id from j;
update jobs set status = 'delivered' where id = t.org('jB');

do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
insert into t.ids select 'orgA', public.create_garage('Ganesh Auto', '+9779800000001');
update organizations set address = 'Kalanki', municipality = 'Kathmandu' where id = t.org('orgA');
insert into t.ids select 'v1', asset_id from public.add_vehicle(t.org('orgA'), 'ba 86 pa 4567', '{"kind":"two_wheeler","fuel":"petrol"}', '+9779800000011', 'Ram Bahadur', false);
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
  select t.org('orgA'), a.id, a.customer_id, 'Servicing' from assets a where a.id = t.org('v1') returning id)
insert into t.ids select 'j1', id from j;
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
  select t.org('orgA'), a.id, a.customer_id, 'Brakes' from assets a where a.id = t.org('v1') returning id)
insert into t.ids select 'j2', id from j;
insert into job_lines (job_id, org_id, kind, description, qty, unit_price_paisa) values
  (t.org('j1'), t.org('orgA'), 'part', 'Engine oil', 1, 100000);
insert into payments (org_id, job_id, amount_paisa, method, note) values (t.org('orgA'), t.org('j1'), 30000, 'cash', 'secret staff note');
insert into payments (org_id, job_id, amount_paisa, method) values (t.org('orgA'), t.org('j1'), 1000, 'qr');
select public.void_payment((select id from payments where amount_paisa = 1000), 'entered by mistake');
insert into t.tok select 'l1', public.share_job_link(t.org('j1'));

-- ---------------------------------------------------------------- receipt numbers
select ok((select receipt_no is null from jobs where id = t.org('j1')), 'no receipt number before delivery');
update jobs set status = 'delivered' where id = t.org('j1');
select is((select receipt_no from jobs where id = t.org('j1')), 1, 'first delivery gets receipt R-1 in this garage');
update jobs set status = 'delivered' where id = t.org('j2');
select is((select receipt_no from jobs where id = t.org('j2')), 2, 'the next delivery gets R-2');
update jobs set status = 'ready' where id = t.org('j1');
update jobs set status = 'delivered' where id = t.org('j1');
select is((select receipt_no from jobs where id = t.org('j1')), 1, 'reopening and delivering again keeps the same receipt number');
select throws_ok($$update jobs set receipt_no = 99 where id = t.org('j1')$$, '42501', null, 'the app cannot set receipt numbers');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b1'); end $$;
select is((select receipt_no from jobs where id = t.org('jB')), 1, 'each garage counts its own receipts');

-- ---------------------------------------------------------------- the receipt on the private link
do $$ begin
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
end $$;
select is((public.get_job_by_token(t.token('l1')) -> 'job' ->> 'receipt_no')::int, 1, 'the link shows the receipt number');
select is((public.get_job_by_token(t.token('l1')) -> 'job' ->> 'paid_paisa')::bigint, 30000::bigint, 'the link shows what was paid');
select is((public.get_job_by_token(t.token('l1')) -> 'job' ->> 'balance_paisa')::bigint, 70000::bigint, 'the link shows the balance');
select is(jsonb_array_length(public.get_job_by_token(t.token('l1')) -> 'payments'), 1, 'voided payments are not shown');
select ok(position('secret staff note' in public.get_job_by_token(t.token('l1'))::text) = 0, 'payment notes are never shown');
select ok(position('9800000011' in public.get_job_by_token(t.token('l1'))::text) = 0, 'the customer''s phone is never shown');
select is(public.get_job_by_token(t.token('l1')) -> 'garage' ->> 'address', 'Kalanki, Kathmandu', 'the receipt shows the garage address');
select is(public.get_job_by_token(t.token('l1')) ->> 'customer_first_name', 'Ram', 'first name only');

select * from finish();
rollback;
