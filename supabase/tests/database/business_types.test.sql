-- Foundations Part 1 tests: business types, verification, business details (PAN), security.
-- Everything is rolled back at the end, so it leaves no data behind.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(28);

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
  ('00000000-0000-0000-0000-0000000000c1', '9779800000093', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000d1', '9779800000094', now(), 'authenticated', 'authenticated');

do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b1'); end $$;
insert into t.ids select 'orgB', public.create_garage('Bishnu Workshop', '+9779800000002');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
insert into t.ids select 'orgA', public.create_garage('Ganesh Auto', '+9779800000001');
do $$ begin
  perform public.invite_member(t.org('orgA'), '+9779800000093', 'mechanic');
  perform public.invite_member(t.org('orgA'), '+9779800000094', 'manager');
end $$;
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000c1'); perform public.accept_invites(); end $$;
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000d1'); perform public.accept_invites(); end $$;

-- ---------------------------------------------------------------- business types
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
select is((select status from business_types where org_id = t.org('orgA') and type = 'garage'), 'active', 'a new garage gets the garage type');
select ok(private.org_has_type(t.org('orgA'), 'garage'), 'org_has_type: garage');
select ok(not private.org_has_type(t.org('orgA'), 'parts_seller'), 'org_has_type: not a parts seller yet');
select is(public.request_business_type(t.org('orgA'), 'parts_seller'), 'active', 'owner switches on parts seller at once');
select ok(private.org_has_type(t.org('orgA'), 'parts_seller'), 'parts seller is now on');
select is(public.request_business_type(t.org('orgA'), 'dealer_service'), 'requested', 'a dealer service centre waits for our check');
select ok(not private.org_has_type(t.org('orgA'), 'dealer_service'), 'requested is not active');
select is(public.request_business_type(t.org('orgA'), 'parts_seller'), 'active', 'asking again changes nothing');
select is((select count(*)::int from business_types where org_id = t.org('orgA')), 3, 'no duplicate types');
select throws_ok($$update business_types set status = 'active' where org_id = t.org('orgA') and type = 'dealer_service'$$, '42501', null,
  'the app cannot approve a type itself');
select throws_ok($$insert into business_types (org_id, type) values (t.org('orgA'), 'fleet')$$, '42501', null, 'the app cannot add types directly');

-- ---------------------------------------------------------------- verification and PAN
select throws_ok($$select public.request_verification(t.org('orgA'))$$, 'P0001', 'pan_required', 'verification needs the PAN first');
select throws_ok($$insert into business_details (org_id, pan) values (t.org('orgA'), '12345678')$$, '23514', null, 'a PAN has 9 digits');
select lives_ok($$insert into business_details (org_id, pan, vat_registered) values (t.org('orgA'), '123456789', false)$$, 'owner saves the PAN');
select is(public.request_verification(t.org('orgA')), 'pending', 'owner asks for verification');
select is(public.request_verification(t.org('orgA')), 'pending', 'asking again changes nothing');
select throws_ok($$update organizations set verification_status = 'verified' where id = t.org('orgA')$$, '42501', null,
  'the app cannot verify itself');
select is((select count(*)::int from audit_log where org_id = t.org('orgA') and diff::text like '%123456789%'), 0, 'the PAN is never written to the audit log');

-- ---------------------------------------------------------------- roles
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000c1'); end $$;
select throws_ok($$select public.request_business_type(t.org('orgA'), 'fleet')$$, '42501', 'forbidden', 'a mechanic cannot switch on types');
select is((select count(*)::int from business_details where org_id = t.org('orgA')), 0, 'a mechanic cannot see the PAN');
select throws_ok($$insert into business_details (org_id, pan) values (t.org('orgA'), '987654321')$$, '42501', 'forbidden', 'a mechanic cannot change business details');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000d1'); end $$;
select is((select count(*)::int from business_details where org_id = t.org('orgA')), 1, 'a manager can see the PAN');

-- ---------------------------------------------------------------- garage B
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b1'); end $$;
select is((select count(*)::int from business_types where org_id = t.org('orgA')) + (select count(*)::int from business_details where org_id = t.org('orgA')), 0,
  'garage B sees none of A''s types or details');
select throws_ok($$select private.admin_record_check(t.org('orgA'), 'pan', 'passed', 'Hacker', null, 'verified')$$, '42501', null,
  'app users cannot run our team''s check');

-- ---------------------------------------------------------------- our team decides (service side)
reset role;
select lives_ok($$select private.admin_record_check(t.org('orgA'), 'pan', 'passed', 'Bikash', 'PAN checked on IRD site', 'verified')$$, 'our team verifies');
select ok((select verification_status = 'verified' and verified_at is not null from organizations where id = t.org('orgA')), 'the business is verified');
select lives_ok($$select private.admin_decide_type(t.org('orgA'), 'dealer_service', 'active', 'Brand letter checked')$$, 'our team approves the dealer service type');
select lives_ok($$delete from organizations where id = t.org('orgA')$$, 'a whole business with types, checks and details can be deleted');

select * from finish();
rollback;
