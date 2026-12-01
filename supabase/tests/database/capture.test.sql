-- Foundations Part 2 tests: chassis number and cross-garage vehicle identity, part source on lines,
-- battery health readings, security. Everything is rolled back at the end, so it leaves no data behind.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(46);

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
grant execute on all functions in schema t to authenticated, anon;

insert into auth.users (id, phone, phone_confirmed_at, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', '9779800000091', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', '9779800000092', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c1', '9779800000093', now(), 'authenticated', 'authenticated');

do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b1'); end $$;
insert into t.ids select 'orgB', public.create_garage('Bishnu Workshop', '+9779800000002');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
insert into t.ids select 'orgA', public.create_garage('Ganesh Auto', '+9779800000001');
do $$ begin perform public.invite_member(t.id('orgA'), '+9779800000093', 'mechanic'); end $$;
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000c1'); perform public.accept_invites(); end $$;

-- ---------------------------------------------------------------- chassis number on the vehicle
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
insert into t.ids select 'ev', asset_id from public.add_vehicle(t.id('orgA'), 'Ba 1 Pa 1001',
  '{"kind":"two_wheeler","fuel":"electric","chassis_no":" me4-jc 451.2ab "}', '+9779800000101', 'Ram', false);
insert into t.ids select 'pet', asset_id from public.add_vehicle(t.id('orgA'), 'Ba 1 Pa 1002',
  '{"kind":"two_wheeler","fuel":"petrol"}', '+9779800000102', 'Sita', false);

select is((select attributes ->> 'chassis_no' from assets where id = t.id('ev')), 'ME4JC4512AB', 'the chassis number is stored in one form');
select throws_ok($$select * from public.add_vehicle(t.id('orgA'), 'Ba 1 Pa 1009', '{"kind":"car","fuel":"petrol","chassis_no":"ab"}', '+9779800000109', 'X', false)$$,
  'P0001', 'attributes_invalid', 'a too short chassis number is refused');
select throws_ok($$update assets set attributes = '{"kind":"two_wheeler","fuel":"petrol","chassis_no":"straße123"}' where id = t.id('pet')$$,
  'P0001', 'attributes_invalid', 'non-Latin letters are refused');
select throws_ok($$update assets set attributes = '{"kind":"two_wheeler","fuel":"petrol","chassis_no":12345678}' where id = t.id('pet')$$,
  'P0001', 'attributes_invalid', 'a chassis number must be text');
select lives_ok($$select * from public.add_vehicle(t.id('orgA'), 'Ba 1 Pa 1003', '{"kind":"car","fuel":"hybrid"}', '+9779800000103', 'Hari', false)$$,
  'hybrid is a fuel');
update assets set attributes = '{"kind":"two_wheeler","fuel":"electric","make":"Yatri"}' where id = t.id('ev');
select is((select attributes ->> 'chassis_no' from assets where id = t.id('ev')), 'ME4JC4512AB', 'an older app editing the vehicle keeps the chassis number');
update assets set attributes = attributes || '{"chassis_no":null}' where id = t.id('ev');
select ok((select not (attributes ? 'chassis_no') from assets where id = t.id('ev')), 'a null removes the chassis number');
update assets set attributes = attributes || '{"chassis_no":"ME4JC4512AB"}' where id = t.id('ev');
insert into t.ids select 'gEV', global_vehicle_id from assets where id = t.id('ev');

-- ---------------------------------------------------------------- one vehicle across garages and plates
insert into t.ids select 'late', asset_id from public.add_vehicle(t.id('orgA'), 'Ba 1 Pa 1004',
  '{"kind":"two_wheeler","fuel":"electric"}', '+9779800000104', 'Gita', false);
insert into t.ids select 'gLate', global_vehicle_id from assets where id = t.id('late');
update assets set attributes = attributes || '{"chassis_no":"MA3EWB22S00123456"}' where id = t.id('late');
select is((select global_vehicle_id from assets where id = t.id('late')), t.id('gLate'), 'adding a chassis keeps the same vehicle record');

do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b1'); end $$;
insert into t.ids select 'bNew', asset_id from public.add_vehicle(t.id('orgB'), 'Ba 2 Pa 2002',
  '{"kind":"two_wheeler","fuel":"electric","chassis_no":"ME4JC4512AB"}', '+9779800000201', 'Ram', false);
select is((select global_vehicle_id from assets where id = t.id('bNew')), t.id('gEV'), 'same chassis with a new plate in another garage: the same vehicle');
insert into t.ids select 'bLate', asset_id from public.add_vehicle(t.id('orgB'), 'Ba 1 Pa 1004',
  '{"kind":"two_wheeler","fuel":"electric"}', '+9779800000202', 'Gita', false);
select is((select global_vehicle_id from assets where id = t.id('bLate')), t.id('gLate'), 'same plate without a chassis finds the same vehicle');
select throws_ok($$select * from global_vehicles$$, '42501', null, 'apps still cannot read the cross-garage vehicle record');
select is((select count(*)::int from assets where id = t.id('ev')), 0, 'garage B still cannot see garage A''s vehicle');

reset role;
select ok((select chassis_key = 'ME4JC4512AB' and plate_key = private.plate_key('Ba 2 Pa 2002') from global_vehicles where id = t.id('gEV')),
  'the cross-garage record keeps the chassis and the latest plate');
select is((select array_agg(column_name::text order by column_name) from information_schema.columns
           where table_schema = 'public' and table_name = 'global_vehicles'),
  array['chassis_key', 'created_at', 'id', 'plate_key'], 'the cross-garage record holds no personal data');
select is(private.chassis_key(' me4-jc ४५१.2ab '), 'ME4JC4512AB', 'SQL and app normalise the same way (Devanagari digits too)');

-- ---------------------------------------------------------------- part source on lines
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
insert into t.ids select 'job1', public.sync_create_job('00000000-0000-4000-8000-000000000101', t.id('orgA'), t.id('pet'), 'Brake noise');
select lives_ok($$insert into job_lines (job_id, org_id, kind, description, qty, unit_price_paisa, part_source, seller_name, part_brand, part_number)
  values (t.id('job1'), t.id('orgA'), 'part', 'Brake pad', 1, 45000, 'local_seller', '  Shrestha Parts ', ' Bosch ', ' BP-1 ')$$,
  'a part line with source, seller, brand and part number');
select ok((select seller_name = 'Shrestha Parts' and part_brand = 'Bosch' and part_number = 'BP-1' from job_lines where description = 'Brake pad'),
  'part details are trimmed');
select throws_ok($$insert into job_lines (job_id, org_id, kind, description, qty, unit_price_paisa, part_source)
  values (t.id('job1'), t.id('orgA'), 'part', 'Mirror', 1, 1000, 'smuggled')$$, '23514', null, 'an unknown part source is refused');
insert into job_lines (job_id, org_id, kind, description, qty, unit_price_paisa, part_source, part_brand)
  values (t.id('job1'), t.id('orgA'), 'labour', 'Fitting', 1, 20000, 'genuine_dealer', 'Honda');
select ok((select part_source is null and part_brand is null from job_lines where description = 'Fitting'), 'labour lines never keep part details');
insert into job_lines (job_id, org_id, kind, description, qty, unit_price_paisa, part_source, seller_name)
  values (t.id('job1'), t.id('orgA'), 'part', 'Chain', 1, 90000, 'customer_brought', 'X');
select ok((select seller_name is null from job_lines where description = 'Chain'), 'no seller when the customer brought the part');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000c1'); end $$;
select lives_ok($$update job_lines set part_source = 'genuine_dealer', seller_name = 'Syakar' where description = 'Brake pad'$$, 'a mechanic can change the source');
select lives_ok($$select public.sync_add_line('00000000-0000-4000-8000-000000000201', t.id('job1'), 'part', 'Engine oil', 1, 85000, 3)$$,
  'older apps still send lines the old way');
select lives_ok($$select public.sync_add_line(p_id => '00000000-0000-4000-8000-000000000202', p_job => t.id('job1'), p_kind => 'part',
  p_description => 'Oil filter', p_qty => 1, p_unit_price_paisa => 30000, p_position => 4, p_part_source => 'genuine_dealer', p_seller_name => 'Syakar')$$,
  'offline lines carry the part source');
select public.sync_add_line(p_id => '00000000-0000-4000-8000-000000000202', p_job => t.id('job1'), p_kind => 'part',
  p_description => 'Oil filter', p_qty => 1, p_unit_price_paisa => 30000, p_position => 4, p_part_source => 'genuine_dealer', p_seller_name => 'Syakar');
select ok((select count(*) = 1 and min(part_source) = 'genuine_dealer' and min(seller_name) = 'Syakar' from job_lines where description = 'Oil filter'),
  'sent twice: still one line, with its source');

-- ---------------------------------------------------------------- battery health
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
insert into t.ids select 'job2', public.sync_create_job('00000000-0000-4000-8000-000000000102', t.id('orgA'), t.id('ev'), 'Service');
select lives_ok($$insert into battery_readings (org_id, job_id, soh_pct, method, device) values (t.id('orgA'), t.id('job2'), 92, 'vehicle_display', '  ')$$,
  'a battery reading on an EV job');
select ok((select asset_id = t.id('ev') and read_by = '00000000-0000-0000-0000-0000000000a1' and device is null from battery_readings where soh_pct = 92),
  'the vehicle and who read it are set by the server');
select throws_ok($$insert into battery_readings (org_id, job_id, soh_pct, method) values (t.id('orgA'), t.id('job2'), 101, 'tester')$$, '23514', null,
  'more than 100 % is refused');
select throws_ok($$insert into battery_readings (org_id, job_id, soh_pct, method) values (t.id('orgA'), t.id('job2'), 80, 'guess')$$, '23514', null,
  'an unknown method is refused');
select throws_ok($$insert into battery_readings (org_id, job_id, soh_pct, method) values (t.id('orgA'), t.id('job1'), 80, 'tester')$$, 'P0001', 'no_drive_battery',
  'no battery health on a petrol vehicle');
select throws_ok($$insert into battery_readings (org_id, job_id, asset_id, soh_pct, method) values (t.id('orgA'), t.id('job2'), t.id('pet'), 80, 'tester')$$,
  '42501', null, 'the app cannot choose the vehicle');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000c1'); end $$;
select lives_ok($$insert into battery_readings (org_id, job_id, soh_pct, method, device) values (t.id('orgA'), t.id('job2'), 90, 'tester', 'Foxwell BT705')$$,
  'a mechanic can record battery health');
select throws_ok($$update battery_readings set soh_pct = 99 where job_id = t.id('job2')$$, '42501', null, 'readings cannot be edited');
do $$ begin delete from battery_readings where job_id = t.id('job2'); end $$;
select is((select count(*)::int from battery_readings where job_id = t.id('job2')), 2, 'a mechanic cannot delete readings');
do $$ begin
  insert into battery_readings (org_id, job_id, soh_pct, method) values (t.id('orgA'), t.id('job2'), 89, 'bms_app'), (t.id('orgA'), t.id('job2'), 88, 'bms_app'),
    (t.id('orgA'), t.id('job2'), 87, 'bms_app');
end $$;
select throws_ok($$insert into battery_readings (org_id, job_id, soh_pct, method) values (t.id('orgA'), t.id('job2'), 86, 'bms_app')$$, 'P0001', 'too_many_readings',
  'at most 5 readings per job');

do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b1'); end $$;
select is((select count(*)::int from battery_readings where job_id = t.id('job2')), 0, 'garage B cannot see garage A''s readings');
select throws_ok($$insert into battery_readings (org_id, job_id, soh_pct, method) values (t.id('orgA'), t.id('job2'), 50, 'tester')$$, '42501', null,
  'garage B cannot add readings to garage A');
select throws_ok($$insert into battery_readings (org_id, job_id, soh_pct, method) values (t.id('orgB'), t.id('job2'), 50, 'tester')$$, 'P0002', 'not_found',
  'nor with its own business id on garage A''s job');
select is((select count(*)::int from job_lines where job_id = t.id('job1')), 0, 'garage B cannot see garage A''s part lines');

do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
do $$ begin delete from battery_readings where soh_pct = 92; end $$;
select is((select count(*)::int from battery_readings where job_id = t.id('job2')), 4, 'the owner can remove a wrong reading');
select ok(exists (select 1 from audit_log where org_id = t.id('orgA') and entity = 'battery_readings' and action = 'delete'), 'the removal is in the audit log');

-- ---------------------------------------------------------------- battery health written with a new job (New job form)
select is(public.sync_create_job('00000000-0000-4000-8000-000000000103', t.id('orgA'), t.id('ev'), 'Check-up', p_battery_soh => 88, p_battery_method => 'bms_app'),
  '00000000-0000-4000-8000-000000000103'::uuid, 'a new EV job can carry a battery reading');
select ok((select count(*) = 1 and min(soh_pct) = 88 and min(method) = 'bms_app' from battery_readings where job_id = '00000000-0000-4000-8000-000000000103'),
  'the reading is saved with the job');
select public.sync_create_job('00000000-0000-4000-8000-000000000103', t.id('orgA'), t.id('ev'), 'Check-up', p_battery_soh => 88, p_battery_method => 'bms_app');
select is((select count(*)::int from battery_readings where job_id = '00000000-0000-4000-8000-000000000103'), 1, 'sent twice: still one reading');
select lives_ok($$select public.sync_create_job('00000000-0000-4000-8000-000000000104', t.id('orgA'), t.id('pet'), 'Oil', p_battery_soh => 90)$$,
  'a reading on a petrol vehicle never blocks the job');
select ok((select exists (select 1 from jobs where id = '00000000-0000-4000-8000-000000000104')
             and not exists (select 1 from battery_readings where job_id = '00000000-0000-4000-8000-000000000104')), '... the job opens without the reading');

reset role;
select lives_ok($$delete from organizations where id = t.id('orgA')$$, 'a whole business with readings and part details can be deleted');

select * from finish();
rollback;
