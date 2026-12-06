-- Foundations Part 3A tests: locked documents (estimates, receipts), numbering per fiscal year without gaps,
-- no edit / no delete, cancel with reason, QR check, security. Everything is rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(44);

create schema t;
grant usage on schema t to authenticated, anon;
create table t.ids (k text primary key, v uuid);
grant all on t.ids to authenticated, anon;
create table t.txt (k text primary key, v text);
grant all on t.txt to authenticated, anon;
create function t.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
end $$;
create function t.id(p_key text) returns uuid language sql stable as $$ select v from t.ids where k = p_key $$;
create function t.tx(p_key text) returns text language sql stable as $$ select v from t.txt where k = p_key $$;
create function t.line(p_job uuid, p_desc text, p_paisa bigint) returns void language sql as $$
  insert into public.job_lines (job_id, org_id, kind, description, qty, unit_price_paisa)
  select j.id, j.org_id, 'part', p_desc, 1, p_paisa from public.jobs j where j.id = p_job $$;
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
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
insert into t.ids select 'v1', asset_id from public.add_vehicle(t.id('orgA'), 'Ba 1 Pa 3001', '{"kind":"two_wheeler","fuel":"petrol"}', '+9779800000111', 'Ram', false);
insert into t.ids select 'j1', public.sync_create_job('00000000-0000-4000-8000-000000000301', t.id('orgA'), t.id('v1'), 'Servicing');
insert into t.ids select 'j2', public.sync_create_job('00000000-0000-4000-8000-000000000302', t.id('orgA'), t.id('v1'), 'Brakes');
insert into t.ids select 'j3', public.sync_create_job('00000000-0000-4000-8000-000000000303', t.id('orgA'), t.id('v1'), 'Noise');
select t.line(t.id('j1'), 'Engine oil', 85000);
select t.line(t.id('j2'), 'Brake pad', 45000);

-- ---------------------------------------------------------------- estimates
insert into t.ids select 'e1', (public.issue_estimate(t.id('j1'))).id;
select is((select number from documents where id = t.id('e1')), 1, 'the first estimate gets number 1');
select is((public.issue_estimate(t.id('j1'))).id, t.id('e1'), 'unchanged: the same estimate, no new number');
select is((select snapshot -> 'customer' ->> 'name' from documents where id = t.id('e1')), 'Ram', 'the frozen copy has the customer');
select is((select total_paisa from documents where id = t.id('e1')), 85000::bigint, 'and the total');
select t.line(t.id('j1'), 'Oil filter', 30000);
insert into t.ids select 'e2', (public.issue_estimate(t.id('j1'))).id;
select is((select number from documents where id = t.id('e2')), 2, 'a changed estimate gets the next number');
select ok((select status = 'issued' and replaced_by = t.id('e2') from documents where id = t.id('e1')), 'the old estimate stays, pointing to the newer one');
select is((select (snapshot ->> 'total_paisa')::bigint from documents where id = t.id('e1')), 85000::bigint, 'the old estimate never changes');
select throws_ok($$select public.issue_estimate(t.id('j3'))$$, 'P0001', 'no_lines', 'no estimate without lines');

-- ---------------------------------------------------------------- locked
select throws_ok($$insert into documents (org_id, kind, fiscal_year, number, snapshot, content_hash, total_paisa, check_token)
  values (t.id('orgA'), 'receipt', 2083, 99, '{}', 'x', 1, 'x')$$, '42501', null, 'the app cannot write documents');
select throws_ok($$update documents set total_paisa = 1 where id = t.id('e1')$$, '42501', null, 'the app cannot change a document');
select throws_ok($$delete from documents where id = t.id('e1')$$, '42501', null, 'the app cannot delete a document');
select throws_ok($$select * from document_counters$$, '42501', null, 'the app cannot see or touch the counters');

-- ---------------------------------------------------------------- cancel an estimate
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000c1'); end $$;
select lives_ok($$select public.issue_estimate(t.id('j2'))$$, 'a mechanic can issue an estimate (share or print)');
select throws_ok($$select public.cancel_document(t.id('e1'), 'Wrong price')$$, '42501', 'forbidden', 'a mechanic cannot cancel');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a1'); end $$;
select throws_ok($$select public.cancel_document(t.id('e1'), ' x ')$$, 'P0001', 'reason_required', 'a cancel needs a reason');
select lives_ok($$select public.cancel_document(t.id('e1'), 'Wrong price')$$, 'the owner cancels with a reason');
select ok((select status = 'cancelled' and cancel_reason = 'Wrong price' and cancelled_by = '00000000-0000-0000-0000-0000000000a1' and cancelled_at is not null
           from documents where id = t.id('e1')), 'who, when and why are kept');
select throws_ok($$select public.cancel_document(t.id('e1'), 'Again')$$, 'P0001', 'already_cancelled', 'cancelled once only');

-- ---------------------------------------------------------------- receipts follow the job
update jobs set status = 'delivered' where id = t.id('j1');
insert into t.ids select 'r1', receipt_doc_id from jobs where id = t.id('j1');
select ok((select kind = 'receipt' and number = 1 and status = 'issued' from documents where id = t.id('r1')), 'delivery issues receipt 1 (its own count)');
select is((select receipt_no from jobs where id = t.id('j1')), 1, 'the job shows the receipt number (older apps too)');
select throws_ok($$select public.cancel_document(t.id('r1'), 'Mistake')$$, 'P0001', 'receipt_follows_job', 'a receipt is not cancelled by hand');
update jobs set status = 'ready' where id = t.id('j1');
update jobs set status = 'delivered' where id = t.id('j1');
select is((select receipt_doc_id from jobs where id = t.id('j1')), t.id('r1'), 'delivered again unchanged: the same receipt');
update jobs set status = 'ready' where id = t.id('j1');
select t.line(t.id('j1'), 'Chain lube', 20000);
update jobs set status = 'delivered' where id = t.id('j1');
insert into t.ids select 'r2', receipt_doc_id from jobs where id = t.id('j1');
select ok((select number = 2 and total_paisa = 135000 from documents where id = t.id('r2')), 'changed: a new receipt with the next number');
select ok((select status = 'cancelled' and cancel_reason = 'replaced' and replaced_by = t.id('r2') from documents where id = t.id('r1')),
  'the old receipt is kept as cancelled, replaced by the new one');
select is((select receipt_no from jobs where id = t.id('j1')), 2, 'the job shows the new number');
update jobs set status = 'delivered' where id = t.id('j2');
select is((select receipt_no from jobs where id = t.id('j2')), 3, 'numbers have no gaps');
update jobs set status = 'ready' where id = t.id('j2');
update jobs set status = 'cancelled' where id = t.id('j2');
select ok((select status = 'cancelled' and cancel_reason = 'job cancelled' from documents where kind = 'receipt' and job_id = t.id('j2')),
  'a cancelled job cancels its receipt');
select is((select count(*)::int from documents where kind = 'receipt' and org_id = t.id('orgA')), 3, 'no receipt is ever deleted');

-- ---------------------------------------------------------------- other garages and the QR check
insert into t.txt select 'tok', check_token from documents where id = t.id('r2');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b1'); end $$;
select is((select count(*)::int from documents where org_id = t.id('orgA')), 0, 'garage B sees none of A''s documents');
select throws_ok($$select public.issue_estimate(t.id('j1'))$$, 'P0002', 'not_found', 'garage B cannot issue A''s estimates');
select throws_ok($$select public.cancel_document(t.id('e2'), 'Hacked')$$, 'P0002', 'not_found', 'garage B cannot cancel A''s documents');
reset role;
do $$ begin
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
end $$;
select ok((select public.check_document(t.tx('tok')) ->> 'garage' = 'Ganesh Auto'
               and public.check_document(t.tx('tok')) ->> 'kind' = 'receipt'
               and (public.check_document(t.tx('tok')) ->> 'total_paisa')::bigint = 135000
               and public.check_document(t.tx('tok')) ->> 'status' = 'issued'), 'anyone with the QR code sees garage, type, status and total');
select is((select array_agg(k order by k) from jsonb_object_keys(public.check_document(t.tx('tok'))) k),
  array['cancelled_at', 'fiscal_year', 'garage', 'issued_at', 'kind', 'number', 'replaced', 'status', 'total_paisa'],
  'and nothing about the customer');
select ok(public.check_document('not-a-code') is null and public.check_document(repeat('A', 43)) is null, 'a wrong code shows nothing');
select throws_ok($$select count(*) from documents$$, '42501', null, 'anonymous users cannot read documents');

-- ---------------------------------------------------------------- service side: still locked, fiscal years
reset role;
select throws_ok($$update documents set total_paisa = 1 where id = t.id('r2')$$, 'P0001', 'document_locked', 'not even our team can change a document');
select throws_ok($$delete from documents where id = t.id('r2')$$, 'P0001', 'document_locked', 'nor delete one');
select throws_ok($$update documents set status = 'issued', cancelled_at = null, cancel_reason = null where id = t.id('r1')$$, 'P0001', 'document_locked',
  'a cancelled document cannot be revived');
select is(private.fiscal_year('2026-07-16 18:14:00+00'), 2082, 'the last minute of FY 2082/83 (Nepal time)');
select is(private.fiscal_year('2026-07-16 18:15:00+00'), 2083, '1 Shrawan 2083, 00:00 Nepal time: FY 2083/84');
select is(private.fiscal_year('2040-01-01 00:00:00+00'), null, 'outside the calendar: no number (instead of a wrong one)');
select is((select fiscal_year from documents where id = t.id('r2')), private.fiscal_year(now()), 'documents are numbered in the current fiscal year');
select is((select count(*)::int from audit_log where diff::text like '%98000000%'), 0, 'the audit trail stores no phone numbers');
select lives_ok($$delete from organizations where id = t.id('orgA')$$, 'a whole business with its documents can be deleted');

select * from finish();
rollback;
