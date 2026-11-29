-- Step 2 security and behaviour tests: customers, vehicles, consents, search.
-- Everything is rolled back at the end, so it leaves no data behind.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(36);

-- ---------------------------------------------------------------- test helpers (rolled back)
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
  ('00000000-0000-0000-0000-0000000000c1', '9779800000003', now(), 'authenticated', 'authenticated');

-- garages: A (with mechanic M) and B
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
insert into t.ids select 'orgA', public.create_garage('Ganesh Auto', '+9779800000001');
do $$ begin perform public.invite_member(t.org('orgA'), '+9779800000003', 'mechanic'); end $$;
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b1'); end $$;
insert into t.ids select 'orgB', public.create_garage('Bishnu Workshop', '+9779800000002');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000c1'); perform public.accept_invites(); end $$;

-- ---------------------------------------------------------------- owner A adds vehicles
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
insert into t.ids select 'v1', asset_id from public.add_vehicle(t.org('orgA'), 'ba 86 pa 4567',
  '{"kind":"two_wheeler","fuel":"petrol","make":"Honda"}', '+9779800000011', 'Ram', true);
insert into t.ids select 'cust1', customer_id from assets where id = t.org('v1');
select is((select identifier_key from assets where id = t.org('v1')), 'BA-86-PA-4567', 'server computes the plate key');
select ok((select global_vehicle_id is not null from assets where id = t.org('v1')), 'vehicle is linked to a global record');
select is((select count(*)::int from consents where customer_id = t.org('cust1') and revoked_at is null), 1, 'reminder consent stored');
select is((select asset_id from public.add_vehicle(t.org('orgA'), 'बा ८६ प ४५६७',
  '{"kind":"two_wheeler","fuel":"petrol"}', '+9779800000099', 'Someone', false)), t.org('v1'),
  'same plate written in Nepali opens the existing vehicle');
insert into t.ids select 'v2', asset_id from public.add_vehicle(t.org('orgA'), 'Ba 1 Cha 2345',
  '{"kind":"car","fuel":"petrol"}', '+9779800000011', 'Other name', false);
select is((select count(*)::int from customers where org_id = t.org('orgA')), 1, 'same phone reuses the customer');
select throws_ok($$select * from public.add_vehicle(t.org('orgA'), '1234', '{"kind":"car","fuel":"petrol"}', '+9779800000011', 'Ram', false)$$,
  'P0001', 'plate_invalid', 'a plate without letters is refused');
select throws_ok($$select * from public.add_vehicle(t.org('orgA'), 'Ba 2 Pa 22', '{"kind":"truck","fuel":"petrol"}', '+9779800000011', 'Ram', false)$$,
  'P0001', 'attributes_invalid', 'unknown vehicle kind is refused');
select throws_ok($$insert into assets (org_id, customer_id, identifier_raw, identifier_key, attributes)
  values (t.org('orgA'), t.org('cust1'), 'Ba 5 Pa 55', 'FAKE', '{"kind":"car","fuel":"petrol"}')$$,
  '42501', null, 'the app cannot set the plate key itself');
update assets set identifier_raw = 'Ba 86 Pa 4568' where id = t.org('v1');
select is((select identifier_key from assets where id = t.org('v1')), 'BA-86-PA-4568', 'plate key is recomputed on edit');
select is((select count(*)::int from public.search_assets(t.org('orgA'), '4568')), 1, 'search by plate digits');
select is((select count(*)::int from public.search_assets(t.org('orgA'), 'ba 86 pa')), 1, 'search by partial plate');
select is((select count(*)::int from public.search_assets(t.org('orgA'), 'ram')), 2, 'search by customer name');
select is((select count(*)::int from public.search_assets(t.org('orgA'), '0000011')), 2, 'search by phone digits');
select is((select count(*)::int from public.search_assets(t.org('orgA'), '')), 2, 'empty search lists recent vehicles');

-- ---------------------------------------------------------------- garage B tries to reach A's data
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b1'); end $$;
select is((select count(*)::int from customers), 0, 'B cannot see A''s customers');
select is((select count(*)::int from assets), 0, 'B cannot see A''s vehicles');
select is((select count(*)::int from public.search_assets(t.org('orgA'), '')), 0, 'B finds nothing when searching garage A');
select throws_ok($$select * from public.add_vehicle(t.org('orgA'), 'Ba 9 Pa 9', '{"kind":"car","fuel":"petrol"}', '+9779800000021', 'X', false)$$,
  '42501', null, 'B cannot add vehicles to garage A');
update customers set name = 'Hacked' where id = t.org('cust1');
select throws_ok($$insert into assets (org_id, customer_id, identifier_raw, attributes)
  values (t.org('orgB'), t.org('cust1'), 'Ba 9 Pa 9999', '{"kind":"two_wheeler","fuel":"petrol"}')$$,
  '23503', null, 'B cannot attach a vehicle to A''s customer');
select throws_ok($$select count(*) from global_vehicles$$, '42501', null, 'apps cannot read global vehicles');
select throws_ok($$select public.set_reminder_consent(t.org('cust1'), false)$$, 'P0002', 'not_found', 'B cannot change A''s consents');

-- ---------------------------------------------------------------- mechanic M in garage A
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000c1'); end $$;
select lives_ok($$select * from public.add_vehicle(t.org('orgA'), 'Ba 3 Pa 3333', '{"kind":"two_wheeler","fuel":"electric"}', '+9779800000012', 'Shyam', false)$$,
  'mechanic can add a vehicle');
select throws_ok($$update assets set archived_at = now() where id = t.org('v1')$$, '42501', null, 'mechanic cannot archive a vehicle');
select throws_ok($$update customers set archived_at = now() where id = t.org('cust1')$$, '42501', null, 'mechanic cannot archive a customer');

-- ---------------------------------------------------------------- back to owner A
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
select is((select name from customers where id = t.org('cust1')), 'Ram', 'B''s edit did not change A''s customer');
select lives_ok($$update assets set archived_at = now() where id = t.org('v2')$$, 'owner can archive a vehicle');
select is((select count(*)::int from public.search_assets(t.org('orgA'), '2345')), 0, 'archived vehicle is hidden from search');
select public.set_reminder_consent(t.org('cust1'), false);
select is((select count(*)::int from consents where customer_id = t.org('cust1') and revoked_at is null), 0, 'consent can be withdrawn');
select throws_ok($$update consents set revoked_at = null where customer_id = t.org('cust1')$$,
  'P0001', 'consent_already_revoked', 'a withdrawn consent cannot be revived');
select lives_ok($$select public.change_vehicle_owner(t.org('v1'), '+9779800000013', 'Hari')$$, 'vehicle can change owner');
select is((select c.name from assets a join customers c on c.id = a.customer_id where a.id = t.org('v1')), 'Hari', 'vehicle now belongs to the new owner');
select ok((select count(*) from audit_log where entity in ('customers', 'assets', 'consents')) >= 8, 'changes are written to the audit trail');
select is((select count(*)::int from audit_log where diff::text like '%98000000%'), 0, 'audit trail stores no phone numbers');

-- ---------------------------------------------------------------- anonymous
reset role;
do $$ begin
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
end $$;
select throws_ok($$select count(*) from customers$$, '42501', null, 'anonymous users cannot read customers');
select throws_ok($$select * from public.search_assets(gen_random_uuid(), '')$$, '42501', null, 'anonymous users cannot search');
select throws_ok($$select * from public.add_vehicle(gen_random_uuid(), 'Ba 1 Pa 1', '{}', '+9779800000031', 'X', false)$$,
  '42501', null, 'anonymous users cannot add vehicles');

select * from finish();
rollback;
