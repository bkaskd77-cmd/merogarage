-- Security tests for Step 1. Run with: supabase test db  (or inside a transaction on a dev DB).
-- Everything is rolled back at the end, so it leaves no data behind.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(26);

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

-- ---------------------------------------------------------------- owner A creates garage A
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
insert into t.ids select 'orgA', public.create_garage('Ganesh Auto', '+9779800000001');
select is((select count(*)::int from organizations), 1, 'A sees exactly one garage');
select is((select role::text from members where user_id = '00000000-0000-0000-0000-0000000000a1'), 'owner', 'A is owner');

-- ---------------------------------------------------------------- owner B creates garage B
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b1'); end $$;
insert into t.ids select 'orgB', public.create_garage('Bishnu Workshop', '+9779800000002');
select is((select count(*)::int from organizations), 1, 'B sees only its own garage');
select is((select count(*)::int from organizations where id = t.org('orgA')), 0, 'B cannot see garage A');
select is((select count(*)::int from members where org_id = t.org('orgA')), 0, 'B cannot see A''s staff');
update organizations set name = 'Hacked' where id = t.org('orgA');
select throws_ok(
  $$insert into organizations (name, phone, created_by) values ('Fake', '+9779800000009', '00000000-0000-0000-0000-0000000000b1')$$,
  '42501', null, 'B cannot insert garages directly');
select throws_ok(
  $$insert into members (org_id, user_id, role) values (t.org('orgA'), '00000000-0000-0000-0000-0000000000b1', 'owner')$$,
  '42501', null, 'B cannot add itself to garage A');
select throws_ok($$select public.invite_member(t.org('orgA'), '+9779800000003', 'mechanic')$$,
  '42501', null, 'B cannot invite into garage A');
select throws_ok($$select private.write_audit(null, 'x', 'y', null, null)$$,
  '42501', null, 'clients cannot write fake audit entries');

-- ---------------------------------------------------------------- back to A
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
select is((select name from organizations where id = t.org('orgA')), 'Ganesh Auto', 'B''s update did not change garage A');
select throws_ok($$select public.invite_member(t.org('orgA'), '+9779800000003', 'owner')$$,
  'P0001', 'owner_not_invitable', 'nobody can invite an owner');
select lives_ok($$select public.invite_member(t.org('orgA'), '+9779800000003', 'mechanic', 'Ramesh')$$,
  'A invites a mechanic');
select throws_ok(
  $$select public.set_member_active((select id from members where user_id = '00000000-0000-0000-0000-0000000000a1'), false)$$,
  'P0001', 'last_owner', 'the last owner cannot be deactivated');
update organizations set address = 'Kalanki' where id = t.org('orgA');
select is((select address from organizations where id = t.org('orgA')), 'Kalanki', 'owner can edit the garage profile');
select ok((select count(*) from audit_log where org_id = t.org('orgA')) >= 3, 'owner sees the audit trail');

-- ---------------------------------------------------------------- mechanic M accepts
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000c1'); end $$;
select is(public.accept_invites(), 1, 'M accepts one invite by phone');
select is((select count(*)::int from organizations), 1, 'M now sees garage A');
select is((select role::text from members where user_id = '00000000-0000-0000-0000-0000000000c1'), 'mechanic', 'M is a mechanic');
update organizations set name = 'Mechanic edit' where id = t.org('orgA');
select is((select name from organizations where id = t.org('orgA')), 'Ganesh Auto', 'mechanic cannot edit the garage');
select throws_ok($$select public.invite_member(t.org('orgA'), '+9779800000004', 'cashier')$$,
  '42501', null, 'mechanic cannot invite staff');
select is((select count(*)::int from audit_log), 0, 'mechanic cannot read the audit trail');
select is(public.accept_invites(), 0, 'an invite cannot be used twice');

-- ---------------------------------------------------------------- limits and anonymous access
do $$ begin
  perform t.login('00000000-0000-0000-0000-0000000000b1');
  perform public.create_garage('B two', '+9779800000002');
  perform public.create_garage('B three', '+9779800000002');
end $$;
select throws_ok($$select public.create_garage('B four', '+9779800000002')$$,
  'P0001', 'too_many_garages', 'max 3 garages per user');

reset role;
do $$ begin
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
end $$;
select throws_ok($$select count(*) from organizations$$, '42501', null, 'anonymous users cannot read garages');
select throws_ok($$select public.create_garage('Anon', '+9779800000005')$$, '42501', null, 'anonymous users cannot create garages');
select throws_ok($$select private.is_member(gen_random_uuid())$$, '42501', null, 'anonymous users cannot use private helpers');

select * from finish();
rollback;
