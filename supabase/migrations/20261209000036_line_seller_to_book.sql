-- Owner feedback 9 Dec 2026: the shop typed on a part line ("Where is the part from" → dealer / local shop / used)
-- and the seller book in Settings are the same thing; the garage must not type a shop twice.
-- A shop name saved on a part line joins the garage's seller book (same name, any case = the same shop). The app
-- suggests shops from the book while typing. Works for offline lines too (added when the line syncs) and for old
-- app versions. Never blocks the line: a full book (500) is simply not added to.

create or replace function private.job_lines_to_seller_book()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_name text := btrim(new.seller_name);
begin
  if v_name = '' or exists (select 1 from public.part_sellers s where s.org_id = new.org_id and lower(s.name) = lower(v_name)) then
    return null;
  end if;
  if (select count(*) from public.part_sellers s where s.org_id = new.org_id) >= 500 then return null; end if;
  insert into public.part_sellers (org_id, name, created_by) values (new.org_id, v_name, auth.uid()) on conflict do nothing;
  return null;
end $$;

create trigger job_lines_to_seller_book after insert or update of seller_name, part_source on public.job_lines
  for each row when (new.kind = 'part' and new.seller_name is not null
                     and new.part_source in ('genuine_dealer', 'local_seller', 'used'))
  execute function private.job_lines_to_seller_book();

-- Shops typed on earlier lines join the book too (once per garage, first spelling wins, the 500 limit kept).
insert into public.part_sellers (org_id, name)
select y.org_id, y.name
from (
  select x.org_id, x.name,
         row_number() over (partition by x.org_id order by x.created_at) as n,
         (select count(*) from public.part_sellers s where s.org_id = x.org_id) as had
  from (
    select distinct on (l.org_id, lower(btrim(l.seller_name))) l.org_id, btrim(l.seller_name) as name, l.created_at
    from public.job_lines l
    where l.kind = 'part' and l.seller_name is not null and btrim(l.seller_name) <> ''
      and l.part_source in ('genuine_dealer', 'local_seller', 'used')
      and not exists (select 1 from public.part_sellers s where s.org_id = l.org_id and lower(s.name) = lower(btrim(l.seller_name)))
    order by l.org_id, lower(btrim(l.seller_name)), l.created_at
  ) x
) y
where y.had + y.n <= 500
on conflict do nothing;
