-- Parts desk: a part to get belongs to its work line (owner, 8 Dec 2026: "why do we have parts in two places?").
-- The garage adds the part once, in "Work and parts", and ticks "Need to get". The getting status lives on
-- part_requests (not on job_lines), so asking and ordering never change the estimate or the customer's approval.
-- Expand-only: older app versions never read or write line_id.

alter table public.part_requests
  add column line_id uuid references public.job_lines (id) on delete set null;
create unique index part_requests_line_uidx on public.part_requests (line_id) where line_id is not null;

grant insert (line_id) on public.part_requests to authenticated;

-- The line must be on the same job. Afterwards it only changes to empty (when the line is deleted).
create or replace function private.part_requests_line_check()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.line_id is not null and not exists (
         select 1 from public.job_lines l where l.id = new.line_id and l.job_id = new.job_id and l.org_id = new.org_id) then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
  elsif new.line_id is not null and new.line_id is distinct from old.line_id then
    new.line_id := old.line_id;
  end if;
  return new;
end $$;
create trigger part_requests_line_check before insert or update of line_id on public.part_requests
  for each row execute function private.part_requests_line_check();

-- A line taken off the bill: a part not yet ordered is no longer needed. An ordered one stays (it is coming),
-- without its line. Lines change only on open jobs (job_lines_before_write runs first and refuses closed jobs).
create or replace function private.job_lines_parts_on_delete()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.part_requests set status = 'not_needed'
  where line_id = old.id and status in ('to_get', 'asked');
  return old;
end $$;
create trigger job_lines_parts_on_delete before delete on public.job_lines
  for each row execute function private.job_lines_parts_on_delete();

revoke execute on function private.part_requests_line_check(), private.job_lines_parts_on_delete() from public, anon, authenticated;

-- list_open_parts from 20261207000029, showing the line's current name and quantity when the part has a line.
create or replace function public.list_open_parts(p_org uuid, p_offset integer default 0)
returns table (id uuid, job_id uuid, job_number integer, plate text, name text, qty numeric, part_number text, status text,
               expected_on date, seller_name text, created_at timestamptz, late boolean)
language sql stable security invoker set search_path = '' as $$
  select r.id, r.job_id, j.number, a.identifier_key, coalesce(l.description, r.name), coalesce(l.qty, r.qty), r.part_number, r.status,
         r.expected_on, s.name, r.created_at,
         (r.status = 'ordered' and r.expected_on < (now() at time zone 'Asia/Kathmandu')::date) as late
  from public.part_requests r
  join public.jobs j on j.id = r.job_id
  join public.assets a on a.id = r.asset_id
  left join public.job_lines l on l.id = r.line_id
  left join public.part_sellers s on s.id = r.seller_id
  where r.org_id = p_org and r.status in ('to_get', 'asked', 'ordered')
  order by (r.status = 'ordered' and r.expected_on < (now() at time zone 'Asia/Kathmandu')::date) desc,
           r.expected_on nulls last, r.created_at, r.id
  limit 30 offset greatest(coalesce(p_offset, 0), 0);
$$;
revoke execute on function public.list_open_parts(uuid, integer) from public, anon;
grant execute on function public.list_open_parts(uuid, integer) to authenticated;
