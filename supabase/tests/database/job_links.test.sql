-- Step 3 Part B tests: estimate links (tokens, public read, approve / call request, revoke, expiry).
-- Everything is rolled back at the end, so it leaves no data behind.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(33);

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
create function t.org(p_key text) returns uuid language sql stable as $$ select v from t.ids where k = p_key $$;
create function t.token(p_key text) returns text language sql stable as $$ select v from t.tok where k = p_key $$;
grant execute on all functions in schema t to authenticated, anon;

insert into auth.users (id, phone, phone_confirmed_at, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', '9779800000001', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', '9779800000002', now(), 'authenticated', 'authenticated');

do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b1'); end $$;
insert into t.ids select 'orgB', public.create_garage('Bishnu Workshop', '+9779800000002');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
insert into t.ids select 'orgA', public.create_garage('Ganesh Auto', '+9779800000001');
insert into t.ids select 'v1', asset_id from public.add_vehicle(t.org('orgA'), 'ba 86 pa 4567',
  '{"kind":"two_wheeler","fuel":"petrol"}', '+9779800000011', 'Ram Bahadur Thapa', false);
insert into t.ids select 'cust1', customer_id from assets where id = t.org('v1');
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
           values (t.org('orgA'), t.org('v1'), t.org('cust1'), 'Servicing') returning id)
insert into t.ids select 'j1', id from j;
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
           values (t.org('orgA'), t.org('v1'), t.org('cust1'), 'Brakes') returning id)
insert into t.ids select 'j2', id from j;
insert into job_lines (job_id, org_id, kind, description, qty, unit_price_paisa) values
  (t.org('j1'), t.org('orgA'), 'part', 'Engine oil', 1, 85000),
  (t.org('j1'), t.org('orgA'), 'labour', 'Servicing', 1, 50000);

-- ---------------------------------------------------------------- staff share a link
insert into t.tok select 'l1', public.share_job_link(t.org('j1'));
select ok(t.token('l1') ~ '^[A-Za-z0-9_-]{43}$', 'link token is 256-bit base64url');
select is(public.share_job_link(t.org('j1')), t.token('l1'), 'sharing again gives the same link');
select throws_ok($$insert into job_links (job_id, org_id, token) values (t.org('j2'), t.org('orgA'), repeat('a', 43))$$,
  '42501', null, 'the app cannot choose a token');
insert into t.tok select 'l2', public.share_job_link(t.org('j2'));

do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b1'); end $$;
select throws_ok($$select public.share_job_link(t.org('j1'))$$, 'P0002', 'not_found', 'B cannot share A''s job');
select is((select count(*)::int from job_links), 0, 'B cannot see A''s links');

-- ---------------------------------------------------------------- the vehicle owner opens the link (anonymous)
do $$ begin perform t.anon(); end $$;
select ok(public.get_job_by_token(t.token('l1')) is not null, 'a valid link shows the job');
select is(public.get_job_by_token(t.token('l1')) ->> 'plate', 'BA-86-PA-4567', 'the link shows the plate');
select is(public.get_job_by_token(t.token('l1')) ->> 'customer_first_name', 'Ram', 'the link shows the first name only');
select ok(position('9800000011' in public.get_job_by_token(t.token('l1'))::text) = 0, 'the link never shows the customer''s phone');
select is((public.get_job_by_token(t.token('l1')) -> 'job' ->> 'total_paisa')::bigint, 135000::bigint, 'the link shows the total');
select is(jsonb_array_length(public.get_job_by_token(t.token('l1')) -> 'lines'), 2, 'the link shows the lines');
select ok(public.get_job_by_token(repeat('A', 43)) is null, 'a made-up token shows nothing');
select ok(public.get_job_by_token('short') is null, 'a malformed token shows nothing');
select throws_ok($$select count(*) from job_links$$, '42501', null, 'anonymous users cannot read link tokens');
select throws_ok($$select public.share_job_link(t.org('j1'))$$, '42501', null, 'anonymous users cannot create links');
select throws_ok($$select public.respond_to_estimate(t.token('l1'), 1, 'approve')$$,
  'P0001', 'version_mismatch', 'approving an old estimate version is refused');
select is(public.respond_to_estimate(t.token('l1'), (public.get_job_by_token(t.token('l1')) -> 'job' ->> 'estimate_version')::int, 'approve'),
  'approved', 'the owner approves the estimate they saw');
select is(public.respond_to_estimate(t.token('l1'), (public.get_job_by_token(t.token('l1')) -> 'job' ->> 'estimate_version')::int, 'approve'),
  'already_approved', 'a second tap changes nothing');
select is(public.respond_to_estimate(t.token('l1'), 0, 'call'), 'call_requested', 'the owner can ask for a call');
select is(public.respond_to_estimate(t.token('l1'), 0, 'call'), 'call_already_requested', 'repeated call requests are ignored for 10 minutes');
select throws_ok($$select public.respond_to_estimate(t.token('l1'), 0, 'hack')$$, 'P0001', 'invalid_answer', 'unknown answers are refused');

-- ---------------------------------------------------------------- back to the garage
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
select is((select approval_method from jobs where id = t.org('j1')), 'link', 'approval is recorded as by link');
select is((select count(*)::int from job_events where job_id = t.org('j1') and kind = 'approval'), 1, 'one approval in the timeline despite two taps');
select is((select count(*)::int from job_events where job_id = t.org('j1') and kind = 'call_request'), 1, 'the call request is in the timeline');
select public.stop_sharing_job(t.org('j1'));
select ok(public.get_job_by_token(t.token('l1')) is null, 'a stopped link shows nothing');
select throws_ok($$select public.respond_to_estimate(t.token('l1'), 0, 'call')$$, 'P0001', 'invalid_link', 'a stopped link cannot be used');
select isnt(public.share_job_link(t.org('j1')), t.token('l1'), 'sharing again makes a new link');
select throws_ok($$update job_links set revoked_at = null where token = t.token('l1')$$,
  'P0001', 'link_already_revoked', 'a stopped link cannot be revived');
update jobs set status = 'cancelled' where id = t.org('j2');
select ok(public.get_job_by_token(t.token('l2')) is null, 'a cancelled job''s link shows nothing');
update jobs set status = 'delivered' where id = t.org('j1');
select throws_ok($$select public.respond_to_estimate(public.share_job_link(t.org('j1')), 0, 'call')$$,
  'P0001', 'job_closed', 'a delivered job cannot be approved or called about from the link');
select ok((select count(*) from audit_log where entity = 'job_links' and action = 'revoke') >= 1, 'stopping a link is audited');

-- ---------------------------------------------------------------- expiry rule
reset role;
select ok(not private.job_link_valid('delivered', now() - interval '31 days', now() - interval '40 days', null)
          and private.job_link_valid('delivered', now() - interval '29 days', now() - interval '40 days', null),
  'links expire 30 days after delivery');
select ok(not private.job_link_valid('working', null, now() - interval '181 days', null), 'links never live longer than 180 days');

select * from finish();
rollback;
