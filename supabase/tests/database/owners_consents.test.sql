-- Foundations Part 4A tests: vehicle owners (claim by phone + plate, own jobs only), consent ledger (owner only,
-- expiry, withdraw, every use logged), and nothing crossing garages without consent. Rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(49);

create schema t;
grant usage on schema t to authenticated, anon;
create table t.ids (k text primary key, v uuid);
grant all on t.ids to authenticated, anon;
create function t.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
end $$;
create function t.id(p_key text) returns uuid language sql stable as $$ select v from t.ids where k = p_key $$;
create function t.line(p_job uuid, p_desc text, p_paisa bigint) returns void language sql as $$
  insert into public.job_lines (job_id, org_id, kind, description, qty, unit_price_paisa)
  select j.id, j.org_id, 'part', p_desc, 1, p_paisa from public.jobs j where j.id = p_job $$;
grant execute on all functions in schema t to authenticated, anon;

-- a1/b1/c1 run garages A/B/C; o1 = Ram (owner now), o2 = Sita (owner before), s1 = someone with no vehicle
insert into auth.users (id, phone, phone_confirmed_at, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', '9779800000091', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', '9779800000092', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c1', '9779800000093', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000e1', '9779800000095', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000e2', '9779800000096', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000e3', '9779800000097', now(), 'authenticated', 'authenticated');

do $$ begin perform t.login('00000000-0000-0000-0000-0000000000c1'); end $$;
insert into t.ids select 'orgC', public.create_garage('Chandra Motors', '+9779800000003');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
insert into t.ids select 'orgA', public.create_garage('Ganesh Auto', '+9779800000001');
insert into t.ids select 'vA', asset_id from public.add_vehicle(t.id('orgA'), 'Ba 5 Pa 5005', '{"kind":"two_wheeler","fuel":"petrol"}', '+9779800000096', 'Sita', false);
insert into t.ids select 'jSita', public.sync_create_job('00000000-0000-4000-8000-000000000401', t.id('orgA'), t.id('vA'), 'Sita job');
select public.change_vehicle_owner(t.id('vA'), '+9779800000095', 'Ram');
insert into t.ids select 'jRam', public.sync_create_job('00000000-0000-4000-8000-000000000402', t.id('orgA'), t.id('vA'), 'Ram job', 15000);
select t.line(t.id('jRam'), 'Engine oil', 85000);
select public.set_reminder_consent((select customer_id from assets where id = t.id('vA')), true);
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b1'); end $$;
insert into t.ids select 'orgB', public.create_garage('Bishnu Workshop', '+9779800000002');
insert into t.ids select 'vB', asset_id from public.add_vehicle(t.id('orgB'), 'BA 5 PA 5005', '{"kind":"two_wheeler","fuel":"petrol"}', '+9779800000095', 'Ram', false);
reset role;
insert into t.ids select 'G', global_vehicle_id from assets where id = t.id('vA');

-- ---------------------------------------------------------------- owner adds the vehicle (phone + plate)
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000e1'); end $$;
select is(public.claim_vehicle('Ba 9 Pa 9999'), 'no_match', 'a plate not under my phone is not added');
select is(public.claim_vehicle('ba 5 pa 5005'), 'claimed', 'my plate under my phone is added (any writing style)');
select is(public.claim_vehicle('BA-5-PA-5005'), 'already', 'adding it again changes nothing');
select is((select count(*)::int from public.my_vehicles()), 1, 'one vehicle in my account');
select is((select garages from public.my_vehicles()), 2, 'known at both garages where I am the customer');
select is((select count(*)::int from public.my_vehicle_jobs(t.id('G'))), 1, 'I see my job');
select is((select complaint from public.my_vehicle_jobs(t.id('G'))), 'Ram job', '... and only my own, never the previous owner''s');
select throws_ok($$select * from owner_vehicles$$, '42501', null, 'no direct access to the owner tables');

do $$ begin perform t.login('00000000-0000-0000-0000-0000000000e2'); end $$;
select is(public.claim_vehicle('Ba 5 Pa 5005'), 'no_match', 'the previous owner cannot add a vehicle that now belongs to someone else');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000e3'); end $$;
select is((select count(*)::int from public.my_vehicle_jobs(t.id('G'))), 0, 'someone who has not added the vehicle sees no jobs');
select is((select count(*)::int from public.my_vehicle_garages(t.id('G'))), 0, '... nor its garages');
do $$ declare i int; begin for i in 1..10 loop perform public.claim_vehicle('Ba 1 Kha ' || (1000 + i)); end loop; end $$;
select is(public.claim_vehicle('Ba 5 Pa 5005'), 'too_many', 'at most 10 wrong tries a day');
select is((select count(*)::int from public.my_vehicles()), 0, 'and still nothing in the account');

-- ---------------------------------------------------------------- nothing crosses without consent
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b1'); end $$;
select is((select count(*)::int from public.vehicle_history(t.id('orgB'), t.id('vB'))), 0, 'garage B sees no history without the owner''s consent');
select is((select count(*)::int from jobs where org_id = t.id('orgA')), 0, 'and still nothing of garage A directly');
select ok(public.history_access(t.id('orgB'), t.id('vB')) is null, 'no share yet: garage B has no access');

-- ---------------------------------------------------------------- the owner shares with garage B
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000e1'); end $$;
insert into t.ids select 'c1', public.grant_history_share(t.id('G'), t.id('orgB'));
select is((select count(*)::int from public.my_vehicle_garages(t.id('G'))), 2, 'the owner picks from the garages that have the vehicle');
select ok((select shared_until is not null from public.my_vehicle_garages(t.id('G')) where org_id = t.id('orgB'))
          and (select shared_until is null from public.my_vehicle_garages(t.id('G')) where org_id = t.id('orgA')), 'and sees with whom it is shared');
select ok((select expires_at between now() + interval '89 days' and now() + interval '91 days' and purpose = 'service'
           from public.my_consents() where id = t.id('c1')), 'it ends by itself after 90 days; purpose kept');
select throws_ok($$select public.grant_history_share(t.id('G'), t.id('orgC'))$$, 'P0001', 'not_your_garage', 'only to a garage that has my vehicle under my phone');
select throws_ok($$select public.grant_history_share(t.id('G'), t.id('orgB'), 'service', 400)$$, 'P0001', 'days_invalid', 'never longer than a year');
select throws_ok($$select public.grant_history_share(t.id('G'), t.id('orgB'), 'gossip')$$, '23514', null, 'only known purposes');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000e3'); end $$;
select throws_ok($$select public.grant_history_share(t.id('G'), t.id('orgB'))$$, 'P0001', 'not_your_vehicle', 'nobody else can share my vehicle');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b1'); end $$;
select throws_ok($$insert into owner_consents (user_id, global_vehicle_id, recipient_org_id, purpose, expires_at)
  values ('00000000-0000-0000-0000-0000000000e1', t.id('G'), t.id('orgB'), 'service', now() + interval '1 day')$$, '42501', null,
  'a garage cannot give itself a consent');
select ok(public.history_access(t.id('orgB'), t.id('vB')) > now() + interval '80 days', 'garage B sees that it has access, and until when');

select is((select count(*)::int from public.vehicle_history(t.id('orgB'), t.id('vB'))), 1, 'with consent garage B sees the owner''s job at garage A');
select ok((select garage = 'Ganesh Auto' and complaint = 'Ram job' and odometer_km = 15000 and work -> 0 ->> 'description' = 'Engine oil'
           from public.vehicle_history(t.id('orgB'), t.id('vB'))), 'what was done, where, at what km');
select ok((select bool_and(work::text not like '%price%' and work::text not like '%85000%') from public.vehicle_history(t.id('orgB'), t.id('vB'))),
  'never the other garage''s prices');
select throws_ok($$select * from public.vehicle_history(t.id('orgB'), t.id('vA'))$$, 'P0002', 'not_found', 'only for a vehicle of its own');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
select is((select count(*)::int from public.vehicle_history(t.id('orgA'), t.id('vA'))), 0, 'the consent is for garage B only');
select ok(public.history_access(t.id('orgB'), t.id('vB')) is null, 'another business cannot check garage B''s access');
select throws_ok($$select * from public.vehicle_history(t.id('orgB'), t.id('vB'))$$, '42501', 'forbidden', 'other businesses cannot ask for garage B');

do $$ begin perform t.login('00000000-0000-0000-0000-0000000000e1'); end $$;
select is((select uses from public.my_consents() where id = t.id('c1')), 3, 'every use is logged, and the owner sees it');
select public.grant_history_share(t.id('G'), t.id('orgB'), 'sale', 30);
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b1'); end $$;
select is((select count(*)::int from public.vehicle_history(t.id('orgB'), t.id('vB'))), 1, 'a renewed consent never shows a job twice');

-- ---------------------------------------------------------------- withdraw and expiry
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000e3'); end $$;
select throws_ok($$select public.withdraw_consent(t.id('c1'))$$, 'P0002', 'not_found', 'nobody else can withdraw my consent');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000e1'); end $$;
select is((select count(*)::int from public.my_consents() where kind = 'vehicle_history' and withdrawn_at is null), 2, 'two shares open');
select is((select public.withdraw_consent(id) from public.my_consents() where id = t.id('c1')), 'withdrawn', 'the owner withdraws one');
select is(public.withdraw_consent(t.id('c1')), 'already', 'withdrawn once');
select public.withdraw_consent(id) from public.my_consents() where kind = 'vehicle_history' and withdrawn_at is null;
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b1'); end $$;
select is((select count(*)::int from public.vehicle_history(t.id('orgB'), t.id('vB'))), 0, 'after withdrawing, garage B sees nothing');
reset role;
insert into owner_consents (user_id, global_vehicle_id, recipient_org_id, purpose, granted_at, expires_at)
values ('00000000-0000-0000-0000-0000000000e1', t.id('G'), t.id('orgB'), 'service', now() - interval '100 days', now() - interval '10 days');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b1'); end $$;
select is((select count(*)::int from public.vehicle_history(t.id('orgB'), t.id('vB'))), 0, 'an expired consent shows nothing');

-- ---------------------------------------------------------------- reminder consents recorded by a garage
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000e1'); end $$;
insert into t.ids select 'r1', id from public.my_consents() where kind = 'reminders';
select is((select garage from public.my_consents() where id = t.id('r1')), 'Ganesh Auto', 'the owner sees which garage may send reminders');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000e3'); end $$;
select throws_ok($$select public.withdraw_reminder_consent(t.id('r1'))$$, 'P0002', 'not_found', 'nobody else can stop them');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000e1'); end $$;
select is(public.withdraw_reminder_consent(t.id('r1')), 'withdrawn', 'the owner stops the reminders from the app');
reset role;
select ok((select revoked_at is not null from consents where id = t.id('r1')), 'the garage''s reminder list honours it');
select ok(exists (select 1 from audit_log where org_id = t.id('orgB') and entity = 'owner_consents' and action = 'consent_grant')
          and exists (select 1 from audit_log where org_id = t.id('orgB') and entity = 'owner_consents' and action = 'consent_withdraw'),
  'consents given and withdrawn are in the garage''s audit trail');
select is((select count(*)::int from audit_log where diff::text like '%98000000%'), 0, 'with no phone numbers');

-- ---------------------------------------------------------------- the owner removes the vehicle; anonymous
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000e1'); end $$;
select public.grant_history_share(t.id('G'), t.id('orgB'));
select is(public.stop_history_share(t.id('G'), t.id('orgB')), 1, 'the owner stops sharing with one garage in one tap');
select public.grant_history_share(t.id('G'), t.id('orgB'));
select public.remove_my_vehicle(t.id('G'));
select is((select count(*)::int from public.my_vehicles()) + (select count(*)::int from public.my_consents() where kind = 'vehicle_history' and withdrawn_at is null), 0,
  'removing the vehicle also ends its shares');
reset role;
do $$ begin
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
end $$;
select throws_ok($$select public.claim_vehicle('Ba 5 Pa 5005')$$, '42501', null, 'anonymous users cannot add vehicles');

select * from finish();
rollback;
