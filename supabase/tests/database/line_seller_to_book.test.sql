-- Migration 036: a shop typed on a part line joins the garage's seller book (no typing twice).
-- Everything is rolled back at the end, so it leaves no data behind.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(9);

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
create function t.book(p_name text) returns int language sql stable as $$
  select count(*)::int from public.part_sellers s where s.org_id = t.id('org') and lower(s.name) = lower(p_name) $$;
create function t.line(p_source text, p_seller text) returns void language sql as $$
  insert into public.job_lines (job_id, org_id, kind, description, qty, unit_price_paisa, part_source, seller_name)
  values (t.id('j1'), t.id('org'), 'part', 'Brake shoe', 1, 80000, p_source, p_seller) $$;
grant execute on all functions in schema t to authenticated, anon;

insert into auth.users (id, phone, phone_confirmed_at, aud, role) values
  ('00000000-0000-0000-0000-0000000000a9', '9779800000073', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c9', '9779800000074', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b9', '9779800000075', now(), 'authenticated', 'authenticated');

do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b9'); end $$;
insert into t.ids select 'orgB', public.create_garage('Bishnu Workshop', '+9779800000002');

do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a9'); end $$;
insert into t.ids select 'org', public.create_garage('Ganesh Auto', '+9779800000001');
do $$ begin perform public.invite_member(t.id('org'), '+9779800000074', 'mechanic'); end $$;
insert into t.ids select 'v1', asset_id from public.add_vehicle(t.id('org'), 'ba 90 pa 1', '{"kind":"two_wheeler","fuel":"petrol"}', '+9779800000011', 'Ram', false);
with j as (insert into jobs (org_id, asset_id, customer_id, complaint)
  select t.id('org'), a.id, a.customer_id, 'Brakes' from assets a where a.id = t.id('v1') returning id)
insert into t.ids select 'j1', id from j;
select public.save_part_seller(t.id('org'), 'Shrestha Auto Parts', '+9779800000031');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000c9'); perform public.accept_invites(); end $$;

-- ---------------------------------------------------------------- the owner types a shop on a line
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a9'); end $$;
select t.line('local_seller', 'Bajaj Parts Center');
select is(t.book('Bajaj Parts Center'), 1, 'a shop typed on a part line joins the seller book');
select t.line('genuine_dealer', 'bajaj parts center');
select is(t.book('Bajaj Parts Center'), 1, 'the same shop in another case is not added twice');
select t.line('used', 'Shrestha Auto Parts');
select is((select count(*)::int || ' ' || max(phone) from part_sellers where org_id = t.id('org') and name = 'Shrestha Auto Parts'), '1 +9779800000031',
  'a shop already in the book is not doubled and keeps its phone');
select t.line('customer_brought', 'Ram ko saathi');
select is(t.book('Ram ko saathi'), 0, '"customer brought it" adds no shop');
update job_lines set seller_name = 'Nabil Motors' where job_id = t.id('j1') and seller_name = 'Bajaj Parts Center';
select is(t.book('Nabil Motors'), 1, 'changing the shop on a line adds the new shop');

-- ---------------------------------------------------------------- a mechanic, another garage, a full book
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000c9'); end $$;
select t.line('local_seller', 'Laxmi Tyres');
select is(t.book('Laxmi Tyres'), 1, 'a mechanic''s line adds the shop too');
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000b9'); end $$;
select is((select count(*)::int from part_sellers where org_id = t.id('org')), 0, 'garage B cannot see A''s seller book');
reset role;
insert into part_sellers (org_id, name)
select t.id('org'), 'Shop ' || g from generate_series(1, 500 - (select count(*)::int from part_sellers where org_id = t.id('org'))) g;
do $$ begin perform t.login('00000000-0000-0000-0000-0000000000a9'); end $$;
select lives_ok($$select t.line('local_seller', 'One Too Many Shop')$$, 'a full book never blocks the line');
select is((select count(*)::int from part_sellers where org_id = t.id('org')), 500, 'a full book (500) is not added to');

select * from finish();
rollback;
