-- Parts desk, Part A (docs/specs/parts-desk.md): the parts a job still needs (to get -> asked -> ordered -> arrived),
-- the garage's own private seller book, and whom the garage asked. Sellers stay OFF the platform: the garage asks
-- from its own phone and records it here (E-Commerce Act 2081 question is with the lawyer). New tables only;
-- older app versions never read them. Parts never write job_events (older apps would show unknown kinds wrongly).

-- ================================================================ 1. seller book (private to each garage)
create table public.part_sellers (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations (id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 80 and name = btrim(name)),
  phone      text check (phone ~ '^\+9779[678][0-9]{8}$'),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, org_id)
);
create unique index part_sellers_org_name_uq on public.part_sellers (org_id, lower(name));
create index part_sellers_created_by_idx on public.part_sellers (created_by);
create trigger part_sellers_updated_at before update on public.part_sellers
  for each row execute function private.set_updated_at();
create trigger part_sellers_audit after insert or update or delete on public.part_sellers
  for each row execute function private.audit_row();

alter table public.part_sellers enable row level security;
revoke all on public.part_sellers from anon, authenticated;
grant select on public.part_sellers to authenticated;   -- written only through save_part_seller
create policy part_sellers_select on public.part_sellers for select to authenticated
  using (org_id = any ((select private.my_org_ids())::uuid[]));

-- ================================================================ 2. parts a job needs
create table public.part_requests (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  job_id      uuid not null,
  asset_id    uuid not null,
  name        text not null check (char_length(name) between 1 and 80),
  qty         numeric(6, 2) not null default 1 check (qty > 0 and qty <= 999),
  part_number text check (char_length(part_number) between 1 and 40),
  note        text check (char_length(note) between 1 and 200),
  status      text not null default 'to_get' check (status in ('to_get', 'asked', 'ordered', 'arrived', 'not_needed')),
  seller_id   uuid,
  expected_on date,
  quality     text check (quality in ('genuine', 'local', 'used')),
  asked_at    timestamptz,
  ordered_at  timestamptz,
  arrived_at  timestamptz,
  created_by  uuid default auth.uid() references auth.users (id) on delete set null,
  updated_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, org_id),
  check (status <> 'ordered' or expected_on is not null),
  foreign key (job_id, org_id) references public.jobs (id, org_id) on delete cascade,
  foreign key (asset_id, org_id) references public.assets (id, org_id) on delete cascade,
  foreign key (seller_id, org_id) references public.part_sellers (id, org_id) on delete set null (seller_id)
);
create index part_requests_job_idx on public.part_requests (job_id, org_id, created_at);
create index part_requests_open_idx on public.part_requests (org_id, status, expected_on) where status in ('to_get', 'asked', 'ordered');
create index part_requests_asset_idx on public.part_requests (asset_id, org_id);
create index part_requests_seller_idx on public.part_requests (seller_id);
create index part_requests_created_by_idx on public.part_requests (created_by);
create index part_requests_updated_by_idx on public.part_requests (updated_by);

-- Who asked which seller about which part (written only by record_part_asks).
create table public.part_asks (
  id        bigint generated always as identity primary key,
  org_id    uuid not null,
  part_id   uuid not null,
  seller_id uuid not null,
  asked_at  timestamptz not null default now(),
  asked_by  uuid default auth.uid() references auth.users (id) on delete set null,
  foreign key (part_id, org_id) references public.part_requests (id, org_id) on delete cascade,
  foreign key (seller_id, org_id) references public.part_sellers (id, org_id) on delete cascade
);
create index part_asks_part_idx on public.part_asks (part_id, org_id, asked_at);
create index part_asks_seller_idx on public.part_asks (seller_id, org_id);
create index part_asks_org_at_idx on public.part_asks (org_id, asked_at desc);
create index part_asks_asked_by_idx on public.part_asks (asked_by);

-- ================================================================ 3. rules
create or replace function private.part_requests_before_write()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_status public.job_status;
  v_asset uuid;
  v_today date := (now() at time zone 'Asia/Kathmandu')::date;
begin
  if tg_op = 'INSERT' then
    select j.status, j.asset_id into v_status, v_asset from public.jobs j
    where j.id = new.job_id and j.org_id = new.org_id for update; -- one count at a time per job
    if v_asset is null then raise exception 'not_found' using errcode = 'P0002'; end if;
    if v_status in ('delivered', 'cancelled') then raise exception 'job_closed' using errcode = 'P0001'; end if;
    if (select count(*) from public.part_requests r where r.job_id = new.job_id) >= 30 then
      raise exception 'too_many_parts' using errcode = 'P0001';
    end if;
    new.asset_id := v_asset;
    new.name := btrim(new.name);
    new.part_number := nullif(btrim(new.part_number), '');
    new.note := nullif(btrim(new.note), '');
    new.status := 'to_get';
    new.seller_id := null;
    new.expected_on := null;
    new.quality := null;
    new.asked_at := null;
    new.ordered_at := null;
    new.arrived_at := null;
    new.created_by := auth.uid();
    new.updated_by := auth.uid();
    new.created_at := now();
    new.updated_at := now();
    return new;
  end if;

  -- UPDATE: identity never changes
  new.id := old.id;
  new.org_id := old.org_id;
  new.job_id := old.job_id;
  new.asset_id := old.asset_id;
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  new.name := btrim(new.name);
  new.part_number := nullif(btrim(new.part_number), '');
  new.note := nullif(btrim(new.note), '');

  -- After delivery or cancel only "arrived" / "not needed" may still be set (an order placed earlier still comes).
  select j.status into v_status from public.jobs j where j.id = old.job_id;
  if v_status in ('delivered', 'cancelled') and (
       new.status not in ('arrived', 'not_needed')
       or (new.name, new.qty, new.part_number, new.note, new.seller_id, new.expected_on, new.quality)
          is distinct from (old.name, old.qty, old.part_number, old.note, old.seller_id, old.expected_on, old.quality)) then
    raise exception 'job_closed' using errcode = 'P0001';
  end if;

  if new.status = 'ordered' and (new.expected_on is null
       or (new.expected_on is distinct from old.expected_on and (new.expected_on < v_today - 1 or new.expected_on > v_today + 365))) then
    raise exception 'expected_invalid' using errcode = 'P0001';
  end if;

  new.asked_at := case when new.status = 'asked' and old.status <> 'asked' then now() else old.asked_at end;
  new.ordered_at := case when new.status = 'ordered' and old.status <> 'ordered' then now() else old.ordered_at end;
  new.arrived_at := case when new.status = 'arrived' then coalesce(case when old.status = 'arrived' then old.arrived_at end, now()) else null end;
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end $$;
create trigger part_requests_before_write before insert or update on public.part_requests
  for each row execute function private.part_requests_before_write();
create trigger part_requests_audit after insert or update or delete on public.part_requests
  for each row execute function private.audit_row();
revoke execute on function private.part_requests_before_write() from public, anon, authenticated;

-- When a job is delivered or cancelled, parts never ordered are no longer needed (ordered ones stay).
create or replace function private.parts_on_job_close()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('delivered', 'cancelled') and old.status not in ('delivered', 'cancelled') then
    update public.part_requests set status = 'not_needed'
    where job_id = new.id and org_id = new.org_id and status in ('to_get', 'asked');
  end if;
  return null;
end $$;
create trigger jobs_parts_on_close after update of status on public.jobs
  for each row execute function private.parts_on_job_close();
revoke execute on function private.parts_on_job_close() from public, anon, authenticated;

alter table public.part_requests enable row level security;
revoke all on public.part_requests from anon, authenticated;
grant select, delete on public.part_requests to authenticated;
grant insert (id, org_id, job_id, name, qty, part_number, note) on public.part_requests to authenticated;
grant update (name, qty, part_number, note, status, seller_id, expected_on, quality) on public.part_requests to authenticated;
create policy part_requests_select on public.part_requests for select to authenticated
  using (org_id = any ((select private.my_org_ids())::uuid[]));
create policy part_requests_insert on public.part_requests for insert to authenticated
  with check (org_id = any ((select private.my_org_ids())::uuid[]));
create policy part_requests_update on public.part_requests for update to authenticated
  using (org_id = any ((select private.my_org_ids())::uuid[]))
  with check (org_id = any ((select private.my_org_ids())::uuid[]));
-- Removing (not just "not needed"): only before ordering, by whoever added it or the owner/manager.
create policy part_requests_delete on public.part_requests for delete to authenticated
  using (org_id = any ((select private.my_org_ids())::uuid[]) and status in ('to_get', 'asked')
         and (created_by = (select auth.uid()) or private.has_role(org_id, array['owner', 'manager']::public.member_role[])));

alter table public.part_asks enable row level security;
revoke all on public.part_asks from anon, authenticated;
grant select on public.part_asks to authenticated;
create policy part_asks_select on public.part_asks for select to authenticated
  using (org_id = any ((select private.my_org_ids())::uuid[]));

-- ================================================================ 4. functions the app calls
-- Add a seller to the garage's book, or return the one with the same name (adds a phone if it had none).
create or replace function public.save_part_seller(p_org uuid, p_name text, p_phone text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
  v_id uuid;
begin
  if not private.is_member(p_org) then raise exception 'forbidden' using errcode = '42501'; end if;
  if char_length(v_name) not between 1 and 80 or (v_phone is not null and v_phone !~ '^\+9779[678][0-9]{8}$') then
    raise exception 'seller_invalid' using errcode = 'P0001';
  end if;
  select s.id into v_id from public.part_sellers s where s.org_id = p_org and lower(s.name) = lower(v_name);
  if v_id is not null then
    if v_phone is not null then
      update public.part_sellers set phone = v_phone where id = v_id and phone is null;
    end if;
    return v_id;
  end if;
  if (select count(*) from public.part_sellers s where s.org_id = p_org) >= 500 then
    raise exception 'too_many_sellers' using errcode = 'P0001';
  end if;
  insert into public.part_sellers (org_id, name, phone, created_by) values (p_org, v_name, v_phone, auth.uid())
  returning id into v_id;
  return v_id;
end $$;

-- After the garage shared an ask from its phone: note whom it asked about which parts (one job's open parts).
create or replace function public.record_part_asks(p_parts uuid[], p_seller uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid;
  v_n integer := coalesce(cardinality(p_parts), 0);
  v_today_start timestamptz := ((now() at time zone 'Asia/Kathmandu')::date)::timestamp at time zone 'Asia/Kathmandu';
begin
  if v_n not between 1 and 20 then raise exception 'parts_invalid' using errcode = 'P0001'; end if;
  select s.org_id into v_org from public.part_sellers s where s.id = p_seller;
  if v_org is null or not private.is_member(v_org) then raise exception 'not_found' using errcode = 'P0002'; end if;
  if (select count(distinct r.id) from public.part_requests r
      where r.id = any (p_parts) and r.org_id = v_org and r.status in ('to_get', 'asked', 'ordered')) <> (select count(distinct x) from unnest(p_parts) x)
     or (select count(distinct r.job_id) from public.part_requests r where r.id = any (p_parts)) <> 1 then
    raise exception 'parts_invalid' using errcode = 'P0001';
  end if;
  if (select count(*) from public.part_asks a where a.org_id = v_org and a.asked_at >= v_today_start) + v_n > 300 then
    raise exception 'too_many_asks' using errcode = 'P0001';
  end if;
  insert into public.part_asks (org_id, part_id, seller_id, asked_by)
  select v_org, x, p_seller, auth.uid() from (select distinct unnest(p_parts) as x) d;
  update public.part_requests set status = 'asked' where id = any (p_parts) and status = 'to_get';
  return (select count(distinct x) from unnest(p_parts) x);
end $$;

-- Open parts across the garage's jobs: late first, then by expected date, then oldest. Read rights as the caller.
create or replace function public.list_open_parts(p_org uuid, p_offset integer default 0)
returns table (id uuid, job_id uuid, job_number integer, plate text, name text, qty numeric, part_number text, status text,
               expected_on date, seller_name text, created_at timestamptz, late boolean)
language sql stable security invoker set search_path = '' as $$
  select r.id, r.job_id, j.number, a.identifier_key, r.name, r.qty, r.part_number, r.status,
         r.expected_on, s.name, r.created_at,
         (r.status = 'ordered' and r.expected_on < (now() at time zone 'Asia/Kathmandu')::date) as late
  from public.part_requests r
  join public.jobs j on j.id = r.job_id
  join public.assets a on a.id = r.asset_id
  left join public.part_sellers s on s.id = r.seller_id
  where r.org_id = p_org and r.status in ('to_get', 'asked', 'ordered')
  order by (r.status = 'ordered' and r.expected_on < (now() at time zone 'Asia/Kathmandu')::date) desc,
           r.expected_on nulls last, r.created_at, r.id
  limit 30 offset greatest(coalesce(p_offset, 0), 0);
$$;

revoke execute on function public.save_part_seller(uuid, text, text), public.record_part_asks(uuid[], uuid),
  public.list_open_parts(uuid, integer) from public, anon;
grant execute on function public.save_part_seller(uuid, text, text), public.record_part_asks(uuid[], uuid),
  public.list_open_parts(uuid, integer) to authenticated;

-- ================================================================ 5. link page: "waiting for parts, expected by ..."
-- get_job_by_token from 20261206000028, plus parts_expected_on while the job waits for parts (no part names or prices).
create or replace function public.get_job_by_token(p_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_job public.jobs;
  v_link public.job_links;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{43}$' then return null; end if;
  select * into v_link from public.job_links l where l.token = p_token;
  if v_link.id is null then return null; end if;
  select * into v_job from public.jobs j where j.id = v_link.job_id;
  if not coalesce(private.job_link_open(v_job.status, v_job.delivered_at, v_link.created_at, v_link.revoked_at, v_job.balance_paisa), false) then return null; end if;
  return jsonb_build_object(
    'garage', (select jsonb_build_object('name', o.name, 'phone', o.phone,
                 'address', concat_ws(', ', nullif(o.address, ''), nullif(o.municipality, ''), nullif(o.district, '')))
               from public.organizations o where o.id = v_job.org_id),
    'plate', (select a.identifier_key from public.assets a where a.id = v_job.asset_id),
    'customer_first_name', (select split_part(btrim(c.name), ' ', 1) from public.customers c where c.id = v_job.customer_id),
    'job', jsonb_build_object(
      'number', v_job.number, 'status', v_job.status, 'complaint', v_job.complaint,
      'promised_at', v_job.promised_at, 'created_at', v_job.created_at, 'delivered_at', v_job.delivered_at,
      'subtotal_paisa', v_job.subtotal_paisa, 'discount_paisa', v_job.discount_paisa, 'total_paisa', v_job.total_paisa,
      'paid_paisa', v_job.paid_paisa, 'balance_paisa', v_job.balance_paisa, 'receipt_no', v_job.receipt_no,
      'estimate_version', v_job.estimate_version, 'approved_version', v_job.approved_version,
      'approved_at', v_job.approved_at, 'approval_method', v_job.approval_method, 'call_requested_at', v_job.call_requested_at),
    'receipt', (select jsonb_build_object('number', d.number, 'fiscal_year', d.fiscal_year)
                from public.documents d where d.id = v_job.receipt_doc_id and d.status = 'issued'),
    'confirmation', (select jsonb_build_object('amount_paisa', c.amount_paisa, 'pay_by', c.pay_by, 'confirmed_at', c.confirmed_at)
                     from private.current_confirmation(v_job.id, v_job.receipt_doc_id, v_job.balance_paisa) c),
    'pay_days', '[7, 15, 30]'::jsonb,
    'parts_expected_on', case when v_job.status = 'waiting_parts' then (
      select max(r.expected_on) from public.part_requests r where r.job_id = v_job.id and r.status = 'ordered') end,
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object('kind', l.kind, 'description', l.description, 'qty', l.qty,
               'unit_price_paisa', l.unit_price_paisa, 'line_total_paisa', l.line_total_paisa) order by l.position, l.created_at)
      from public.job_lines l where l.job_id = v_job.id), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object('amount_paisa', p.amount_paisa, 'method', p.method, 'received_at', p.received_at) order by p.received_at)
      from public.payments p where p.job_id = v_job.id and p.voided_at is null), '[]'::jsonb),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object('kind', e.kind, 'status', e.status, 'at', e.at) order by e.at)
      from public.job_events e where e.job_id = v_job.id), '[]'::jsonb)
  );
end $$;
