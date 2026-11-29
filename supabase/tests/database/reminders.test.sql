-- Step 5 Part A tests: settings, scheduling at delivery, today's list, sending rules, opt-out, security.
-- Everything is rolled back at the end, so it leaves no data behind.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(58);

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
grant execute on all functions in schema t to authenticated, anon;

-- ---------------------------------------------------------------- night lock (fixed times, Nepal = UTC+5:45)
select ok(not private.can_log_send('2026-11-29 01:14:00+00'), 'no send recorded before 07:00 Nepal time');
select ok(private.can_log_send('2026-11-29 01:15:00+00'), 'sends are recorded from 07:00');
select ok(private.can_log_send('2026-11-29 15:29:00+00'), 'a send confirmed at 21:14 is still recorded (grace)');
select ok(not private.can_log_send('2026-11-29 15:30:00+00'), 'nothing is recorded from 21:15');
select ok(not private.can_log_send('2026-11-29 18:15:00+00'), 'nothing is recorded at midnight');
-- The rest of the tests must not depend on the clock: pretend it is daytime (rolled back at the end).
create or replace function private.can_log_send(p_at timestamptz) returns boolean language sql stable set search_path = '' as $$ select true $$;

insert into auth.users (id, phone, phone_confirmed_at, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', '9779800000091', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', '9779800000092', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c1', '9779800000093', now(), 'authenticated', 'authenticated');

do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b1'); end $$;
insert into t.ids select 'orgB', public.create_garage('Bishnu Workshop', '+9779800000002');
insert into t.ids select 'vB', asset_id from public.add_vehicle(t.org('orgB'), 'ba 1 kha 1', '{"kind":"two_wheeler","fuel":"petrol"}', '+9779800000021', 'Hari', true);
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
insert into t.ids select 'orgA', public.create_garage('Ganesh Auto', '+9779800000001');
do $$ begin perform public.invite_member(t.org('orgA'), '+9779800000093', 'mechanic'); end $$;
insert into t.ids select 'v1', asset_id from public.add_vehicle(t.org('orgA'), 'ba 86 pa 4567', '{"kind":"two_wheeler","fuel":"petrol"}', '+9779800000011', 'Ram', true);
insert into t.ids select 'v2', asset_id from public.add_vehicle(t.org('orgA'), 'ba 2 cha 2222', '{"kind":"car","fuel":"diesel"}', '+9779800000012', 'Sita', false);
insert into t.ids select 'c1', customer_id from assets where id = t.org('v1');
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
  select t.org('orgA'), a.id, a.customer_id, 'Servicing' from assets a where a.id = t.org('v1') returning id)
insert into t.ids select 'j1', id from j;
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
  select t.org('orgA'), a.id, a.customer_id, 'Brakes' from assets a where a.id = t.org('v2') returning id)
insert into t.ids select 'j2', id from j;
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000c1'); perform public.accept_invites(); end $$;

-- ---------------------------------------------------------------- delivery schedules the next service
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
update jobs set status = 'delivered' where id in (t.org('j1'), t.org('j2'));
select is((select count(*)::int from reminders where asset_id = t.org('v1') and kind = 'service' and status = 'scheduled'), 1,
  'delivering a job schedules one service reminder');
select is((select due_on from reminders where asset_id = t.org('v1') and status = 'scheduled'), t.today() + 90,
  'two-wheeler: next service in 90 days (Nepal date)');
select is((select due_on from reminders where asset_id = t.org('v2') and status = 'scheduled'), t.today() + 180,
  'car: next service in 180 days');
select is((select customer_id from reminders where asset_id = t.org('v1')), t.org('c1'), 'the reminder belongs to the vehicle''s owner');
select is((select source_job_id from reminders where asset_id = t.org('v1')), t.org('j1'), 'the reminder remembers the job');
select is((select remind_on from reminders where asset_id = t.org('v1')), t.today() + 90, 'remind_on = due date');

-- ---------------------------------------------------------------- settings
select lives_ok($$select public.set_reminder_settings(t.org('orgA'), '{"two_wheeler": 60}')$$, 'owner sets the two-wheeler interval');
select is((select service_days from reminder_settings where org_id = t.org('orgA')), '{"two_wheeler": 60, "car": 180, "other": 180}'::jsonb,
  'missing kinds keep their defaults');
select is((select sending_mode from reminder_settings where org_id = t.org('orgA')), 'manual', 'sending starts as manual (free)');
select throws_ok($$select public.set_reminder_settings(t.org('orgA'), '{"two_wheeler": 14}')$$, 'P0001', 'settings_invalid', 'under 15 days is refused');
select throws_ok($$select public.set_reminder_settings(t.org('orgA'), '{"two_wheeler": "90"}')$$, 'P0001', 'settings_invalid', 'text values are refused');
select throws_ok($$select public.set_reminder_settings(t.org('orgA'), '{"bus": 30}')$$, 'P0001', 'settings_invalid', 'unknown kinds are refused');
select throws_ok($$select public.set_reminder_settings(t.org('orgA'), '{"car": 90.5}')$$, 'P0001', 'settings_invalid', 'part days are refused');
select throws_ok($$update reminder_settings set sending_mode = 'auto_sms' where org_id = t.org('orgA')$$, '42501', null,
  'the app cannot switch on paid sending');
update jobs set status = 'ready' where id = t.org('j1');
update jobs set status = 'delivered' where id = t.org('j1');
select is((select count(*)::int from reminders where asset_id = t.org('v1') and kind = 'service' and status = 'scheduled'), 1,
  'delivering again replaces the reminder instead of adding one');
select is((select due_on from reminders where asset_id = t.org('v1') and status = 'scheduled'), t.today() + 60, 'the new interval is used');

do $$ begin perform t.login('00000000-0000-0000-0000-0000000000c1'); end $$;
select throws_ok($$select public.set_reminder_settings(t.org('orgA'), '{"two_wheeler": 30}')$$, '42501', 'forbidden', 'a mechanic cannot change settings');

-- ---------------------------------------------------------------- what the app may not do
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
select throws_ok($$insert into reminders (org_id, asset_id, customer_id, kind, due_on) values (t.org('orgA'), t.org('v1'), t.org('c1'), 'custom', t.today())$$,
  '42501', null, 'the app cannot choose the customer');
select throws_ok($$update reminders set sent_at = now() where asset_id = t.org('v1')$$, '42501', null, 'the app cannot write send times');
select throws_ok($$update reminders set remind_on = t.today() where asset_id = t.org('v1')$$, '42501', null, 'the app cannot move the list date');
select throws_ok($$delete from reminders where asset_id = t.org('v1')$$, '42501', null, 'reminders can never be deleted by the app');
select throws_ok($$insert into reminders (org_id, asset_id, kind, due_on) values (t.org('orgA'), t.org('v1'), 'custom', t.today() - 31)$$,
  'P0001', 'due_invalid', 'dates more than 30 days back are refused');

-- ---------------------------------------------------------------- today's list
select lives_ok($$select public.set_service_reminder(t.org('v1'), 1)$$, 'service reminder set to tomorrow');
select lives_ok($$select public.set_service_reminder(t.org('v2'), 1)$$, 'car service reminder set to tomorrow');
insert into reminders (org_id, asset_id, kind, due_on, note) values (t.org('orgA'), t.org('v1'), 'custom', t.today() - 5, ' Check brakes ');
insert into t.ids select 'r_custom', id from reminders where kind = 'custom';
insert into t.ids select 'r_svc', id from reminders where asset_id = t.org('v1') and kind = 'service' and status = 'scheduled';
select is((select count(*)::int from public.list_reminders(t.org('orgA'))), 2, 'list: overdue + upcoming, only customers with consent');
select is((select kind from public.list_reminders(t.org('orgA')) limit 1), 'custom', 'list: oldest first');
select is(public.reminders_due_count(t.org('orgA')), 1, 'banner counts overdue + today');
select is((select note from reminders where id = t.org('r_custom')), 'Check brakes', 'notes are trimmed');
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
  select t.org('orgA'), a.id, a.customer_id, 'Noise' from assets a where a.id = t.org('v1') returning id)
insert into t.ids select 'j3', id from j;
select is((select count(*)::int from public.list_reminders(t.org('orgA'))), 0, 'a vehicle in the workshop now is not reminded');
update jobs set status = 'cancelled' where id = t.org('j3');
select is((select count(*)::int from public.list_reminders(t.org('orgA'))), 2, 'back in the list when the job is closed');

-- ---------------------------------------------------------------- sending rules
select throws_ok($$select public.mark_reminder((select id from reminders where asset_id = t.org('v2') and status = 'scheduled'), 'sent', 'sms')$$,
  'P0001', 'no_consent', 'no reminder to a customer without consent');
select throws_ok($$select public.mark_reminder(t.org('r_custom'), 'sent', 'email')$$, 'P0001', 'channel_invalid', 'unknown channels are refused');
select lives_ok($$select public.mark_reminder(t.org('r_custom'), 'sent', 'whatsapp')$$, 'owner marks a reminder as sent');
select ok((select status = 'sent' and channel = 'whatsapp' and sent_by = '00000000-0000-0000-0000-0000000000a1' and cost_paisa = 0 and sent_at is not null
           from reminders where id = t.org('r_custom')), 'the send is logged: who, when, channel, cost Rs 0');
select throws_ok($$select public.mark_reminder(t.org('r_custom'), 'skip')$$, 'P0001', 'reminder_closed', 'a sent reminder cannot change');
insert into reminders (org_id, asset_id, kind, due_on) values (t.org('orgA'), t.org('v1'), 'custom', t.today());
select throws_ok($$select public.mark_reminder((select id from reminders where kind = 'custom' and status = 'scheduled'), 'sent', 'sms')$$,
  'P0001', 'too_soon', 'at most one reminder per vehicle and kind every 7 days');
select is((select count(*)::int from public.list_reminders(t.org('orgA')) where kind = 'custom'), 0, 'recently reminded: hidden from the list');
-- quiet hours
reset role;
create or replace function private.can_log_send(p_at timestamptz) returns boolean language sql stable set search_path = '' as $$ select false $$;
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
select throws_ok($$select public.mark_reminder(t.org('r_svc'), 'sent', 'call')$$, 'P0001', 'quiet_hours', 'nothing is sent at night');
reset role;
create or replace function private.can_log_send(p_at timestamptz) returns boolean language sql stable set search_path = '' as $$ select true $$;
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;

-- snooze and skip
select lives_ok($$select public.mark_reminder(t.org('r_svc'), 'snooze')$$, 'snooze');
select is((select snoozed_until from reminders where id = t.org('r_svc')), t.today() + 3, 'snooze = 3 days from today');
select is((select remind_on from reminders where id = t.org('r_svc')), t.today() + 3, 'the list date moves with the snooze');
select lives_ok($$select public.mark_reminder(t.org('r_svc'), 'skip')$$, 'skip');
select is((select status from reminders where id = t.org('r_svc')), 'skipped', 'skipped reminders leave the list');

-- opt-out
select lives_ok($$select public.set_service_reminder(t.org('v1'), 2)$$, 'a new service reminder');
select lives_ok($$select public.set_reminder_consent(t.org('c1'), false)$$, 'customer said stop');
select is((select count(*)::int from public.list_reminders(t.org('orgA'))), 0, 'opt-out: gone from the list at once');

-- ---------------------------------------------------------------- came back
reset role;
alter table reminders disable trigger reminders_prepare;
update reminders set sent_at = now() - interval '2 days' where id = t.org('r_custom');
alter table reminders enable trigger reminders_prepare;
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
select is((select came_back from public.reminder_stats(t.org('orgA'))), 1, 'a job after the reminder counts as came back');
select is((select sent from public.reminder_stats(t.org('orgA'))), 1, 'sent count');

-- ---------------------------------------------------------------- garage B cannot see or touch A's reminders
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b1'); end $$;
select is((select count(*)::int from reminders where org_id = t.org('orgA')), 0, 'garage B sees none of A''s reminders');
select is((select count(*)::int from public.list_reminders(t.org('orgA'))), 0, 'garage B gets an empty list for A');
select throws_ok($$select public.mark_reminder(t.org('r_svc'), 'snooze')$$, 'P0002', 'not_found', 'garage B cannot change A''s reminders');
select throws_ok($$insert into reminders (org_id, asset_id, kind, due_on) values (t.org('orgA'), t.org('v1'), 'custom', t.today())$$,
  '42501', null, 'garage B cannot add reminders to A');

-- ---------------------------------------------------------------- deleting a garage still works
reset role;
select lives_ok($$delete from organizations where id = t.org('orgA')$$, 'a whole garage with reminders can be deleted');

select * from finish();
rollback;
