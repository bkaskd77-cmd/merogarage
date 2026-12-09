-- Parts desk (owner, 9 Dec 2026: "why do we see a different entry?"): the seller and quality given when a part is
-- ordered or bought are copied onto its work line, so nobody types the shop twice and the estimate/receipt show the
-- same source as the parts desk. The parts desk wins (it records the real order). Only open jobs; the line total and
-- so the estimate version never change.

create or replace function private.part_requests_fill_line()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_seller text;
  v_source text;
begin
  if new.line_id is null then return null; end if;
  select s.name into v_seller from public.part_sellers s where s.id = new.seller_id and s.org_id = new.org_id;
  v_source := case new.quality when 'genuine' then 'genuine_dealer' when 'local' then 'local_seller' when 'used' then 'used' end;
  if v_seller is null and v_source is null then return null; end if;
  update public.job_lines l
     set part_source = coalesce(v_source, l.part_source),
         seller_name = coalesce(v_seller, l.seller_name)
   where l.id = new.line_id and l.org_id = new.org_id and l.kind = 'part'
     and (l.part_source is distinct from coalesce(v_source, l.part_source) or l.seller_name is distinct from coalesce(v_seller, l.seller_name))
     and exists (select 1 from public.jobs j where j.id = l.job_id and j.status not in ('delivered', 'cancelled'));
  return null;
end $$;
revoke execute on function private.part_requests_fill_line() from public, anon, authenticated;

create trigger part_requests_fill_line after insert or update of seller_id, quality, line_id on public.part_requests
  for each row execute function private.part_requests_fill_line();

-- Parts already ordered on open jobs: fill their lines once.
update public.job_lines l
   set part_source = coalesce(case r.quality when 'genuine' then 'genuine_dealer' when 'local' then 'local_seller' when 'used' then 'used' end, l.part_source),
       seller_name = coalesce(s.name, l.seller_name)
  from public.part_requests r
  left join public.part_sellers s on s.id = r.seller_id
  join public.jobs j on j.id = r.job_id
 where r.line_id = l.id and l.kind = 'part' and j.status not in ('delivered', 'cancelled')
   and (r.seller_id is not null or r.quality is not null);
