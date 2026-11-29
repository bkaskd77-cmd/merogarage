-- Step 3 Part A tests: job cards, lines, money, status rules, approval, security.
-- Everything is rolled back at the end, so it leaves no data behind.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(43);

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

do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
insert into t.ids select 'orgA', public.create_garage('Ganesh Auto', '+9779800000001');
do $$ begin perform public.invite_member(t.org('orgA'), '+9779800000003', 'mechanic'); end $$;
insert into t.ids select 'v1', asset_id from public.add_vehicle(t.org('orgA'), 'ba 86 pa 4567',
  '{"kind":"two_wheeler","fuel":"petrol"}', '+9779800000011', 'Ram', false);
insert into t.ids select 'cust1', customer_id from assets where id = t.org('v1');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b1'); end $$;
insert into t.ids select 'orgB', public.create_garage('Bishnu Workshop', '+9779800000002');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000c1'); perform public.accept_invites(); end $$;

-- ---------------------------------------------------------------- owner A opens jobs
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
           values (t.org('orgA'), t.org('v1'), t.org('cust1'), 'Servicing') returning id)
insert into t.ids select 'j1', id from j;
select is((select number from jobs where id = t.org('j1')), 1, 'first job is #1');
select is((select status::text from jobs where id = t.org('j1')), 'received', 'new job starts as received');
select is((select count(*)::int from job_events where job_id = t.org('j1')), 1, 'job creation is in the timeline');
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
           values (t.org('orgA'), t.org('v1'), t.org('cust1'), 'Brakes') returning id)
insert into t.ids select 'j2', id from j;
select is((select number from jobs where id = t.org('j2')), 2, 'job numbers count up per garage');
select throws_ok($$insert into jobs (org_id, asset_id, customer_id, complaint, number)
  values (t.org('orgA'), t.org('v1'), t.org('cust1'), 'x', 99)$$, '42501', null, 'the app cannot choose the job number');

-- lines and money
insert into job_lines (job_id, org_id, kind, description, qty, unit_price_paisa) values
  (t.org('j1'), t.org('orgA'), 'part', 'Engine oil', 1, 85000),
  (t.org('j1'), t.org('orgA'), 'labour', 'Servicing', 1, 50000),
  (t.org('j1'), t.org('orgA'), 'part', 'Brake shoe', 1.5, 12345);
select is((select line_total_paisa from job_lines where description = 'Brake shoe'), 18518::bigint, 'line total rounds half up (1.5 × 123.45)');
select is((select subtotal_paisa from jobs where id = t.org('j1')), 153518::bigint, 'subtotal is the sum of the lines');
select is((select total_paisa from jobs where id = t.org('j1')), 153518::bigint, 'total equals subtotal without discount');
update jobs set discount_paisa = 1000 where id = t.org('j1');
select is((select total_paisa from jobs where id = t.org('j1')), 152518::bigint, 'discount is subtracted');
update jobs set discount_paisa = 99999999 where id = t.org('j1');
select is((select total_paisa from jobs where id = t.org('j1')), 0::bigint, 'discount can never exceed the subtotal');
update jobs set discount_paisa = 0 where id = t.org('j1');
select throws_ok($$update jobs set total_paisa = 1 where id = t.org('j1')$$, '42501', null, 'the app cannot set the total');
select throws_ok($$update job_lines set line_total_paisa = 1 where job_id = t.org('j1')$$, '42501', null, 'the app cannot set a line total');

-- approval
select lives_ok($$update jobs set approved_version = estimate_version where id = t.org('j1')$$, 'staff can record an approval in person');
select is((select approval_method from jobs where id = t.org('j1')), 'in_person', 'approval method is in person');
select is((select count(*)::int from job_events where job_id = t.org('j1') and kind = 'approval'), 1, 'approval is in the timeline');
insert into job_lines (job_id, org_id, kind, description, qty, unit_price_paisa)
values (t.org('j1'), t.org('orgA'), 'part', 'Chain lube', 1, 20000);
select ok((select approved_version < estimate_version from jobs where id = t.org('j1')), 'a price change after approval needs a new approval');
select throws_ok($$update jobs set approved_version = 1 where id = t.org('j1')$$, 'P0001', 'approval_version_mismatch', 'an old estimate version cannot be approved');

-- ---------------------------------------------------------------- mechanic M: status rules
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000c1'); end $$;
select lives_ok($$update jobs set status = 'working' where id = t.org('j1')$$, 'mechanic moves a job to working');
select throws_ok($$update jobs set status = 'cancelled' where id = t.org('j1')$$, '42501', 'status_not_allowed', 'mechanic cannot cancel a job');
update jobs set status = 'delivered' where id = t.org('j1');
select ok((select delivered_at is not null from jobs where id = t.org('j1')), 'delivery time is recorded');
select throws_ok($$insert into job_lines (job_id, org_id, kind, description, qty, unit_price_paisa)
  values (t.org('j1'), t.org('orgA'), 'part', 'Late item', 1, 100)$$, 'P0001', 'job_closed', 'no new lines on a delivered job');
select throws_ok($$update jobs set complaint = 'changed' where id = t.org('j1')$$, 'P0001', 'job_closed', 'a delivered job cannot be edited');
select throws_ok($$update jobs set status = 'ready' where id = t.org('j1')$$, '42501', 'status_not_allowed', 'mechanic cannot reopen a job');

-- ---------------------------------------------------------------- owner A: reopen, cancel, assign, suggestions
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
select lives_ok($$update jobs set status = 'ready' where id = t.org('j1')$$, 'owner can reopen a job');
select ok((select delivered_at is null from jobs where id = t.org('j1')), 'reopening clears the delivery time');
select lives_ok($$update jobs set status = 'cancelled' where id = t.org('j2')$$, 'owner can cancel a job');
select throws_ok($$update jobs set assigned_to = '00000000-0000-0000-0000-0000000000b1' where id = t.org('j1')$$,
  'P0001', 'assignee_not_member', 'only staff of this garage can be assigned');
select lives_ok($$update jobs set assigned_to = '00000000-0000-0000-0000-0000000000c1' where id = t.org('j1')$$, 'a mechanic can be assigned');
select is((select unit_price_paisa from public.suggest_job_lines(t.org('orgA'), 'eng') limit 1), 85000::bigint, 'past items are suggested with their last price');

-- ---------------------------------------------------------------- garage B tries to reach A's jobs
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b1'); end $$;
select is((select count(*)::int from jobs), 0, 'B cannot see A''s jobs');
select is((select count(*)::int from job_lines), 0, 'B cannot see A''s job lines');
select is((select count(*)::int from job_events), 0, 'B cannot see A''s job timeline');
select throws_ok($$insert into jobs (org_id, asset_id, customer_id, complaint) values (t.org('orgA'), t.org('v1'), t.org('cust1'), 'x')$$,
  '42501', null, 'B cannot open a job in garage A');
select throws_ok($$insert into job_lines (job_id, org_id, kind, description, qty, unit_price_paisa)
  values (t.org('j1'), t.org('orgB'), 'part', 'x', 1, 1)$$, '23503', null, 'B cannot add lines to A''s job');
select throws_ok($$insert into jobs (org_id, asset_id, customer_id, complaint) values (t.org('orgB'), t.org('v1'), t.org('cust1'), 'x')$$,
  '23503', null, 'B cannot open a job on A''s vehicle');
update jobs set complaint = 'Hacked' where id = t.org('j1');
select is((select count(*)::int from public.suggest_job_lines(t.org('orgA'), '')), 0, 'B gets no price suggestions from A');
select throws_ok($$insert into job_events (job_id, org_id, kind) values (t.org('j1'), t.org('orgB'), 'status')$$,
  '42501', null, 'apps cannot write timeline events');

-- ---------------------------------------------------------------- back to A
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
select is((select complaint from jobs where id = t.org('j1')), 'Servicing', 'B''s edit did not change A''s job');
delete from job_lines where job_id = t.org('j1') and description = 'Chain lube';
select is((select count(*)::int from audit_log where entity = 'job_lines' and action = 'delete'), 1, 'deleting a line is audited');

-- ---------------------------------------------------------------- anonymous
reset role;
do $$ begin
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
end $$;
select throws_ok($$select count(*) from jobs$$, '42501', null, 'anonymous users cannot read jobs');
select throws_ok($$select * from public.suggest_job_lines(gen_random_uuid(), '')$$, '42501', null, 'anonymous users cannot get suggestions');

-- ---------------------------------------------------------------- deleting a whole garage (admin, cascade)
reset role;
select lives_ok($$delete from organizations where id = t.org('orgA')$$, 'a whole garage with jobs and lines can be deleted');
select is((select count(*)::int from jobs where org_id = t.org('orgA')), 0, 'its jobs are gone with it');

select * from finish();
rollback;
