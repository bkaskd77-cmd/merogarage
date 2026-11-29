-- Step 6 Part C tests: offline changes sent later (idempotent, server rules win, security).
-- Everything is rolled back at the end, so it leaves no data behind.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(22);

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
  ('00000000-0000-0000-0000-0000000000a1', '9779800000091', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', '9779800000092', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c1', '9779800000093', now(), 'authenticated', 'authenticated');
insert into t.ids values
  ('job1', '11111111-1111-4111-8111-111111111111'),
  ('job2', '22222222-2222-4222-8222-222222222222'),
  ('jobB', '33333333-3333-4333-8333-333333333333'),
  ('line1', '44444444-4444-4444-8444-444444444444'),
  ('line2', '55555555-5555-4555-8555-555555555555');

do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b1'); end $$;
insert into t.ids select 'orgB', public.create_garage('Bishnu Workshop', '+9779800000002');
insert into t.ids select 'vB', asset_id from public.add_vehicle(t.org('orgB'), 'ba 1 kha 1', '{"kind":"two_wheeler","fuel":"petrol"}', '+9779800000021', 'Hari', false);
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
insert into t.ids select 'orgA', public.create_garage('Ganesh Auto', '+9779800000001');
do $$ begin perform public.invite_member(t.org('orgA'), '+9779800000093', 'mechanic'); end $$;
insert into t.ids select 'v1', asset_id from public.add_vehicle(t.org('orgA'), 'ba 86 pa 4567', '{"kind":"two_wheeler","fuel":"petrol"}', '+9779800000011', 'Ram', true);
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000c1'); perform public.accept_invites(); end $$;

-- ---------------------------------------------------------------- a job made offline, sent twice
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000c1'); end $$;
select is(public.sync_create_job(t.org('job1'), t.org('orgA'), t.org('v1'), 'Servicing', 12000), t.org('job1'), 'mechanic sends a job made offline');
select is(public.sync_create_job(t.org('job1'), t.org('orgA'), t.org('v1'), 'Servicing', 12000), t.org('job1'), 'sending it again is fine');
select is((select count(*)::int from jobs where org_id = t.org('orgA')), 1, 'still only one job');
select is((select customer_id from jobs where id = t.org('job1')), (select customer_id from assets where id = t.org('v1')), 'the customer is the vehicle''s owner');
select ok((select number > 0 from jobs where id = t.org('job1')), 'the server gives the job its number');
select is((select odometer_km from jobs where id = t.org('job1')), 12000, 'details are kept');

-- ---------------------------------------------------------------- lines
select is(public.sync_add_line(t.org('line1'), t.org('job1'), 'part', 'Engine oil', 1, 85000, 0), t.org('line1'), 'a line made offline is sent');
select is(public.sync_add_line(t.org('line1'), t.org('job1'), 'part', 'Engine oil', 1, 85000, 0), t.org('line1'), 'sending it again is fine');
select is((select count(*)::int from job_lines where job_id = t.org('job1')), 1, 'still only one line');
select is((select total_paisa from jobs where id = t.org('job1')), 85000::bigint, 'the total counts it once');

-- ---------------------------------------------------------------- status: resend is a no-op, a stale change is refused
select is(public.sync_set_status(t.org('job1'), 'received', 'working'), 'working'::job_status, 'status change made offline');
select is(public.sync_set_status(t.org('job1'), 'received', 'working'), 'working'::job_status, 'sending it again changes nothing');
select is((select count(*)::int from job_events where job_id = t.org('job1') and status = 'working'), 1, 'only one status event');
update jobs set status = 'ready' where id = t.org('job1');
select throws_ok($$select public.sync_set_status(t.org('job1'), 'working', 'waiting_parts')$$, 'P0001', 'status_changed',
  'someone else moved the job meanwhile: refused, not moved back');
select throws_ok($$select public.sync_set_status(t.org('job1'), 'ready', 'cancelled')$$, '42501', 'status_not_allowed',
  'server rules still apply (a mechanic cannot cancel)');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
select lives_ok($$select public.sync_set_status(t.org('job1'), 'ready', 'delivered')$$, 'owner delivers');
select throws_ok($$select public.sync_add_line(t.org('line2'), t.org('job1'), 'part', 'Late item', 1, 100, 1)$$, 'P0001', 'job_closed',
  'a line for a delivered job is refused');

-- ---------------------------------------------------------------- other garages
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b1'); end $$;
select throws_ok($$select public.sync_create_job(t.org('job2'), t.org('orgB'), t.org('v1'), 'X')$$, 'P0002', 'not_found',
  'garage B cannot open a job on A''s vehicle');
select throws_ok($$select public.sync_set_status(t.org('job1'), 'delivered', 'ready')$$, 'P0002', 'not_found', 'garage B cannot move A''s job');
select is(public.sync_create_job(t.org('job1'), t.org('orgB'), t.org('vB'), 'Reusing A''s job id'), t.org('job1'), 'reusing another garage''s job id');
select is((select count(*)::int from jobs where org_id = t.org('orgB')), 0, '... creates nothing and changes nothing');
reset role;
do $$ begin
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
end $$;
select throws_ok($$select public.sync_create_job(gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), 'X')$$, '42501', null,
  'anonymous users cannot send changes');

select * from finish();
rollback;
