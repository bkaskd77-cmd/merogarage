-- Step 5 Part B tests: bluebook/insurance dates on the vehicle, their reminders, custom reminders, security.
-- Everything is rolled back at the end, so it leaves no data behind.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(31);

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
create function t.sched(p_asset uuid, p_kind text) returns date language sql stable as $$
  select due_on from public.reminders where asset_id = p_asset and kind = p_kind and status = 'scheduled' $$;
grant execute on all functions in schema t to authenticated, anon;
-- Tests must not depend on the clock: pretend it is daytime (rolled back at the end).
create or replace function private.can_log_send(p_at timestamptz) returns boolean language sql stable set search_path = '' as $$ select true $$;

insert into auth.users (id, phone, phone_confirmed_at, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', '9779800000091', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', '9779800000092', now(), 'authenticated', 'authenticated');

do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b1'); end $$;
insert into t.ids select 'orgB', public.create_garage('Bishnu Workshop', '+9779800000002');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
insert into t.ids select 'orgA', public.create_garage('Ganesh Auto', '+9779800000001');
insert into t.ids select 'v1', asset_id from public.add_vehicle(t.org('orgA'), 'ba 86 pa 4567', '{"kind":"two_wheeler","fuel":"petrol"}', '+9779800000011', 'Ram', true);

-- ---------------------------------------------------------------- bluebook date → reminder 7 days before
select lives_ok($$select public.set_vehicle_date(t.org('v1'), 'bluebook', t.today() + 20)$$, 'owner sets the bluebook date');
select is((select attributes ->> 'bluebook_expiry' from assets where id = t.org('v1')), to_char(t.today() + 20, 'YYYY-MM-DD'),
  'the date is stored on the vehicle');
select is(t.sched(t.org('v1'), 'bluebook'), t.today() + 13, 'reminder 7 days before the date');
select lives_ok($$select public.set_vehicle_date(t.org('v1'), 'bluebook', t.today() + 40)$$, 'date changed');
select is((select count(*)::int from reminders where asset_id = t.org('v1') and kind = 'bluebook' and status = 'scheduled'), 1,
  'changing the date replaces the reminder');
select is(t.sched(t.org('v1'), 'bluebook'), t.today() + 33, 'the reminder follows the new date');
select lives_ok($$select public.set_vehicle_date(t.org('v1'), 'insurance', t.today() + 3)$$, 'insurance date close by');
select is(t.sched(t.org('v1'), 'insurance'), t.today() - 4, 'insurance reminder is already due (overdue)');
select is((select count(*)::int from public.list_reminders(t.org('orgA')) where kind = 'insurance'), 1, 'it shows in today''s list');
select is(t.sched(t.org('v1'), 'bluebook'), t.today() + 33, 'bluebook and insurance are independent');

-- ---------------------------------------------------------------- older app versions editing the vehicle keep the dates
update assets set attributes = '{"kind":"two_wheeler","fuel":"petrol","make":"Honda"}' where id = t.org('v1');
select is((select attributes ->> 'bluebook_expiry' from assets where id = t.org('v1')), to_char(t.today() + 40, 'YYYY-MM-DD'),
  'an edit without the dates keeps them');
select is((select attributes ->> 'make' from assets where id = t.org('v1')), 'Honda', 'the edit itself is saved');
select is(t.sched(t.org('v1'), 'bluebook'), t.today() + 33, 'the reminder is untouched');

-- ---------------------------------------------------------------- remove, old and invalid dates
select lives_ok($$select public.set_vehicle_date(t.org('v1'), 'insurance', null)$$, 'insurance date removed');
select ok(not exists (select 1 from assets where id = t.org('v1') and attributes ? 'insurance_expiry'), 'the date is gone from the vehicle');
select is((select count(*)::int from reminders where asset_id = t.org('v1') and kind = 'insurance' and status = 'scheduled'), 0,
  'its upcoming reminder is dropped');
select lives_ok($$select public.set_vehicle_date(t.org('v1'), 'insurance', t.today() - 60)$$, 'a long-past date can be stored');
select is((select count(*)::int from reminders where asset_id = t.org('v1') and kind = 'insurance' and status = 'scheduled'), 0,
  'but gets no reminder');
select throws_ok($$select public.set_vehicle_date(t.org('v1'), 'bluebook', t.today() + 2000)$$, 'P0001', 'attributes_invalid',
  'more than 3 years ahead is refused');
select throws_ok($$update assets set attributes = attributes || '{"bluebook_expiry": "2026-13-01"}' where id = t.org('v1')$$,
  'P0001', 'attributes_invalid', 'impossible dates are refused');
select throws_ok($$update assets set attributes = attributes || '{"bluebook_expiry": 20270101}' where id = t.org('v1')$$,
  'P0001', 'attributes_invalid', 'numbers are refused');
select throws_ok($$select public.set_vehicle_date(t.org('v1'), 'tax', t.today() + 10)$$, 'P0001', 'due_invalid', 'unknown date kinds are refused');

-- ---------------------------------------------------------------- the date can't be faked through the reminder
insert into reminders (org_id, asset_id, kind, due_on) values (t.org('orgA'), t.org('v1'), 'bluebook', t.today() + 1);
select is(t.sched(t.org('v1'), 'bluebook'), t.today() + 33, 'a bluebook reminder always follows the vehicle''s date');

-- ---------------------------------------------------------------- new vehicle with a date
insert into t.ids select 'v2', asset_id from public.add_vehicle(t.org('orgA'), 'ba 2 cha 2222',
  json_build_object('kind', 'car', 'fuel', 'diesel', 'insurance_expiry', to_char(t.today() + 30, 'YYYY-MM-DD'))::jsonb, '+9779800000012', 'Sita', true);
select is(t.sched(t.org('v2'), 'insurance'), t.today() + 23, 'adding a vehicle with a date schedules its reminder');

-- ---------------------------------------------------------------- sent, then renewed next year
select lives_ok($$select public.mark_reminder((select id from reminders where asset_id = t.org('v2') and kind = 'insurance' and status = 'scheduled'), 'sent', 'whatsapp')$$,
  'insurance reminder sent');
select lives_ok($$select public.set_vehicle_date(t.org('v2'), 'insurance', t.today() + 395)$$, 'renewed: next year''s date');
select is(t.sched(t.org('v2'), 'insurance'), t.today() + 388, 'next year''s reminder is scheduled; the sent one stays in the log');

-- ---------------------------------------------------------------- custom reminders: at most 10 upcoming per vehicle
insert into reminders (org_id, asset_id, kind, due_on, note) select t.org('orgA'), t.org('v1'), 'custom', t.today() + g, 'Note ' || g from generate_series(1, 10) g;
select is((select count(*)::int from reminders where asset_id = t.org('v1') and kind = 'custom' and status = 'scheduled'), 10, '10 custom reminders');
select throws_ok($$insert into reminders (org_id, asset_id, kind, due_on, note) values (t.org('orgA'), t.org('v1'), 'custom', t.today() + 11, 'One more')$$,
  'P0001', 'too_many_reminders', 'the 11th is refused');

-- ---------------------------------------------------------------- garage B
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b1'); end $$;
select throws_ok($$select public.set_vehicle_date(t.org('v1'), 'bluebook', t.today() + 10)$$, 'P0002', 'not_found', 'garage B cannot set A''s vehicle dates');

-- ---------------------------------------------------------------- deleting a garage still works
reset role;
select lives_ok($$delete from organizations where id = t.org('orgA')$$, 'a whole garage with dated reminders can be deleted');

select * from finish();
rollback;
