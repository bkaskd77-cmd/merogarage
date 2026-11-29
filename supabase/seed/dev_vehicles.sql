-- DEV ONLY. 200 fake vehicles + customers for testing search and lists (rule 11: fake data only).
-- Puts them in the garage created by the test login +9779800000001. Run once, after that garage exists.
-- Fake phones use the 98100xxxxx range; reminders are never sent from dev (Send-SMS hook blocks it).
do $$
declare
  v_org uuid := (
    select o.id from public.organizations o
    join auth.users u on u.id = o.created_by
    where u.phone = '9779800000001' order by o.created_at limit 1);
begin
  if v_org is null then raise exception 'test garage not found: log in with the first test number and create a garage first'; end if;
  if exists (select 1 from public.customers where org_id = v_org and phone like '+97798100%') then
    raise notice 'already seeded'; return;
  end if;
  insert into public.customers (org_id, name, phone)
  select v_org, (array['Ram','Sita','Hari','Gita','Bishnu','Maya','Krishna','Sarita','Prakash','Anita'])[1 + g % 10] || ' ' || g,
         '+97798100' || lpad(g::text, 5, '0')
  from generate_series(1, 200) g;
  insert into public.assets (org_id, customer_id, identifier_raw, attributes)
  select c.org_id, c.id,
    case when n % 2 = 0 then 'Ba ' || (n % 99 + 1) || ' Pa ' || (1000 + n) else 'बा ' || (n % 99 + 1) || ' प ' || (1000 + n) end,
    jsonb_build_object('kind', 'two_wheeler', 'fuel', case when n % 10 = 0 then 'electric' else 'petrol' end,
      'make', (array['Honda','Bajaj','Yamaha','TVS','Hero','Suzuki','Yatri'])[1 + n % 7])
  from (select c.*, right(c.phone, 5)::int as n from public.customers c
        where c.org_id = v_org and c.phone like '+97798100%') c;
end $$;
