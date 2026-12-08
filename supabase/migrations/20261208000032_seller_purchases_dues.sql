-- Parts desk, Part B1 (docs/specs/parts-desk.md): the garage's seller book, what it paid for parts (purchases)
-- and what it still owes each seller (seller dues). Only recorded: money goes directly from garage to seller,
-- never through MeroGarage (rule 8). Costs, payments and dues are for owner, manager and cashier only.
-- Entries are never deleted; owner/manager cancel one with a reason (like customer payments).

-- ================================================================ 1. seller book details
alter table public.part_sellers
  add column area  text check (area is null or (char_length(area) between 1 and 60 and area = btrim(area))),
  add column notes text check (notes is null or (char_length(notes) between 1 and 200 and notes = btrim(notes))),
  add column sells text[] not null default '{}' check (sells <@ array['two_wheeler', 'car', 'ev']::text[]);

-- Any staff member may correct a seller (name, phone, area, notes, what they sell); no money here.
create or replace function public.update_part_seller(p_seller uuid, p_name text, p_phone text, p_area text, p_notes text, p_sells text[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid;
  v_name text := btrim(coalesce(p_name, ''));
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
begin
  select s.org_id into v_org from public.part_sellers s where s.id = p_seller;
  if v_org is null or not private.is_member(v_org) then raise exception 'not_found' using errcode = 'P0002'; end if;
  if char_length(v_name) not between 1 and 80 or (v_phone is not null and v_phone !~ '^\+9779[678][0-9]{8}$') then
    raise exception 'seller_invalid' using errcode = 'P0001';
  end if;
  begin
    update public.part_sellers
    set name = v_name, phone = v_phone, area = nullif(btrim(coalesce(p_area, '')), ''),
        notes = nullif(btrim(coalesce(p_notes, '')), ''), sells = coalesce(p_sells, '{}')
    where id = p_seller;
  exception
    when unique_violation then raise exception 'seller_exists' using errcode = 'P0001';
    when check_violation then raise exception 'seller_invalid' using errcode = 'P0001';
  end;
end $$;
revoke execute on function public.update_part_seller(uuid, text, text, text, text, text[]) from public, anon;
grant execute on function public.update_part_seller(uuid, text, text, text, text, text[]) to authenticated;

-- Garages where I may see money for parts (owner, manager, cashier). Used by RLS, once per statement.
create or replace function private.my_cost_org_ids()
returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(m.org_id), '{}'::uuid[])
  from public.members m
  where m.user_id = auth.uid() and m.active and m.role in ('owner', 'manager', 'cashier');
$$;
revoke execute on function private.my_cost_org_ids() from public, anon;
grant execute on function private.my_cost_org_ids() to authenticated;

-- ================================================================ 2. purchases
create table public.part_purchases (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations (id) on delete cascade,
  seller_id      uuid not null,
  part_id        uuid references public.part_requests (id) on delete set null,
  job_id         uuid,
  description    text not null check (char_length(description) between 1 and 120 and description = btrim(description)),
  qty            numeric(6, 2) not null default 1 check (qty > 0 and qty <= 999),
  cost_paisa     bigint not null check (cost_paisa > 0 and cost_paisa <= 100000000000),
  paid_now_paisa bigint not null default 0 check (paid_now_paisa >= 0 and paid_now_paisa <= cost_paisa),
  method         text check (method in ('cash', 'qr', 'bank')),
  bought_on      date not null,
  note           text check (note is null or char_length(note) <= 200),
  created_by     uuid default auth.uid() references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  voided_at      timestamptz,
  voided_by      uuid references auth.users (id) on delete set null,
  void_reason    text check (void_reason is null or char_length(btrim(void_reason)) between 3 and 200),
  check ((paid_now_paisa = 0) = (method is null)),
  foreign key (seller_id, org_id) references public.part_sellers (id, org_id),
  foreign key (job_id, org_id) references public.jobs (id, org_id) on delete cascade
);
create index part_purchases_org_seller_idx on public.part_purchases (org_id, seller_id);
create index part_purchases_seller_bought_idx on public.part_purchases (seller_id, bought_on);
create index part_purchases_job_idx on public.part_purchases (job_id, org_id);
create index part_purchases_org_bought_idx on public.part_purchases (org_id, bought_on);
create unique index part_purchases_part_uq on public.part_purchases (part_id) where part_id is not null and voided_at is null;
create index part_purchases_created_by_idx on public.part_purchases (created_by);
create index part_purchases_voided_by_idx on public.part_purchases (voided_by);

create or replace function private.part_purchases_prepare()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kathmandu')::date;
  v_part public.part_requests;
  v_reason text;
begin
  if tg_op = 'INSERT' then
    if not private.has_role(new.org_id, array['owner', 'manager', 'cashier']::public.member_role[]) then
      raise exception 'forbidden' using errcode = '42501';
    end if;
    if new.part_id is not null then
      select * into v_part from public.part_requests r where r.id = new.part_id and r.org_id = new.org_id;
      if v_part.id is null then raise exception 'not_found' using errcode = 'P0002'; end if;
      if v_part.status not in ('ordered', 'arrived') then raise exception 'parts_invalid' using errcode = 'P0001'; end if;
      new.job_id := v_part.job_id;
    end if;
    new.bought_on := coalesce(new.bought_on, v_today);
    if new.bought_on > v_today or new.bought_on < v_today - 60 then
      raise exception 'purchase_date_invalid' using errcode = 'P0001';
    end if;
    new.description := btrim(new.description);
    new.note := nullif(btrim(new.note), '');
    new.created_by := auth.uid();
    new.created_at := now();
    new.voided_at := null;
    new.voided_by := null;
    new.void_reason := null;
    return new;
  end if;
  -- The part was deleted (its foreign key clears the link): keep the purchase, drop only the link.
  if new.part_id is null and old.part_id is not null and new.void_reason is not distinct from old.void_reason then
    new := old;
    new.part_id := null;
    return new;
  end if;
  -- UPDATE = cancel (owner/manager, with a reason). Nothing else can change.
  if old.voided_at is not null then raise exception 'already_voided' using errcode = 'P0001'; end if;
  if not private.has_role(old.org_id, array['owner', 'manager']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  v_reason := btrim(new.void_reason);
  if v_reason is null or char_length(v_reason) < 3 then raise exception 'void_reason_required' using errcode = 'P0001'; end if;
  new := old;
  new.voided_at := now();
  new.voided_by := auth.uid();
  new.void_reason := v_reason;
  return new;
end $$;
create trigger part_purchases_prepare before insert or update on public.part_purchases
  for each row execute function private.part_purchases_prepare();
create trigger part_purchases_audit after insert or update on public.part_purchases
  for each row execute function private.audit_row();
revoke execute on function private.part_purchases_prepare() from public, anon, authenticated;

alter table public.part_purchases enable row level security;
revoke all on public.part_purchases from anon, authenticated;
grant select on public.part_purchases to authenticated;
grant insert (org_id, seller_id, part_id, job_id, description, qty, cost_paisa, paid_now_paisa, method, bought_on, note)
  on public.part_purchases to authenticated;
grant update (void_reason) on public.part_purchases to authenticated;
create policy part_purchases_select on public.part_purchases for select to authenticated
  using (org_id = any ((select private.my_cost_org_ids())::uuid[]));
create policy part_purchases_insert on public.part_purchases for insert to authenticated
  with check (org_id = any ((select private.my_cost_org_ids())::uuid[]));
create policy part_purchases_update on public.part_purchases for update to authenticated
  using (org_id = any ((select private.my_cost_org_ids())::uuid[])) with check (org_id = any ((select private.my_cost_org_ids())::uuid[]));

-- ================================================================ 3. payments to sellers
create table public.seller_payments (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations (id) on delete cascade,
  seller_id    uuid not null,
  amount_paisa bigint not null check (amount_paisa > 0 and amount_paisa <= 100000000000),
  method       text not null check (method in ('cash', 'qr', 'bank')),
  paid_on      date not null,
  note         text check (note is null or char_length(note) <= 200),
  created_by   uuid default auth.uid() references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  voided_at    timestamptz,
  voided_by    uuid references auth.users (id) on delete set null,
  void_reason  text check (void_reason is null or char_length(btrim(void_reason)) between 3 and 200),
  foreign key (seller_id, org_id) references public.part_sellers (id, org_id)
);
create index seller_payments_org_seller_idx on public.seller_payments (org_id, seller_id);
create index seller_payments_seller_paid_idx on public.seller_payments (seller_id, paid_on);
create index seller_payments_org_paid_idx on public.seller_payments (org_id, paid_on);
create index seller_payments_created_by_idx on public.seller_payments (created_by);
create index seller_payments_voided_by_idx on public.seller_payments (voided_by);

-- What the garage owes one seller now: purchases not paid at once, minus payments (cancelled entries don't count).
create or replace function private.seller_due(p_seller uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce((select sum(p.cost_paisa - p.paid_now_paisa) from public.part_purchases p
                   where p.seller_id = p_seller and p.voided_at is null), 0)
       - coalesce((select sum(sp.amount_paisa) from public.seller_payments sp
                   where sp.seller_id = p_seller and sp.voided_at is null), 0);
$$;
revoke execute on function private.seller_due(uuid) from public, anon, authenticated;

create or replace function private.seller_payments_prepare()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kathmandu')::date;
  v_reason text;
begin
  if tg_op = 'INSERT' then
    if not private.has_role(new.org_id, array['owner', 'manager', 'cashier']::public.member_role[]) then
      raise exception 'forbidden' using errcode = '42501';
    end if;
    -- one payment at a time per seller, so two phones can't both pay the same due
    perform 1 from public.part_sellers s where s.id = new.seller_id and s.org_id = new.org_id for update;
    if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
    if new.amount_paisa > private.seller_due(new.seller_id) then
      raise exception 'amount_over_due' using errcode = 'P0001';
    end if;
    new.paid_on := coalesce(new.paid_on, v_today);
    if new.paid_on > v_today or new.paid_on < v_today - 60 then
      raise exception 'purchase_date_invalid' using errcode = 'P0001';
    end if;
    new.note := nullif(btrim(new.note), '');
    new.created_by := auth.uid();
    new.created_at := now();
    new.voided_at := null;
    new.voided_by := null;
    new.void_reason := null;
    return new;
  end if;
  if old.voided_at is not null then raise exception 'already_voided' using errcode = 'P0001'; end if;
  if not private.has_role(old.org_id, array['owner', 'manager']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  v_reason := btrim(new.void_reason);
  if v_reason is null or char_length(v_reason) < 3 then raise exception 'void_reason_required' using errcode = 'P0001'; end if;
  new := old;
  new.voided_at := now();
  new.voided_by := auth.uid();
  new.void_reason := v_reason;
  return new;
end $$;
create trigger seller_payments_prepare before insert or update on public.seller_payments
  for each row execute function private.seller_payments_prepare();
create trigger seller_payments_audit after insert or update on public.seller_payments
  for each row execute function private.audit_row();
revoke execute on function private.seller_payments_prepare() from public, anon, authenticated;

alter table public.seller_payments enable row level security;
revoke all on public.seller_payments from anon, authenticated;
grant select on public.seller_payments to authenticated;
grant insert (org_id, seller_id, amount_paisa, method, paid_on, note) on public.seller_payments to authenticated;
grant update (void_reason) on public.seller_payments to authenticated;
create policy seller_payments_select on public.seller_payments for select to authenticated
  using (org_id = any ((select private.my_cost_org_ids())::uuid[]));
create policy seller_payments_insert on public.seller_payments for insert to authenticated
  with check (org_id = any ((select private.my_cost_org_ids())::uuid[]));
create policy seller_payments_update on public.seller_payments for update to authenticated
  using (org_id = any ((select private.my_cost_org_ids())::uuid[])) with check (org_id = any ((select private.my_cost_org_ids())::uuid[]));

-- ================================================================ 4. seller dues (read rights as the caller: RLS applies)
-- Per seller: what is owed, and since when. Payments clear the oldest purchases first, so "oldest unpaid" is the
-- first purchase whose running credit exceeds everything paid. Mechanics see no rows (RLS).
create or replace function public.list_seller_dues(p_org uuid, p_offset integer default 0)
returns table (seller_id uuid, name text, phone text, due_paisa bigint, oldest_unpaid_on date)
language sql stable security invoker set search_path = '' as $$
  with credit as (
    select p.seller_id, p.bought_on, p.created_at, p.id, p.cost_paisa - p.paid_now_paisa as owed
    from public.part_purchases p
    where p.org_id = p_org and p.voided_at is null and p.cost_paisa > p.paid_now_paisa
  ), paid as (
    select sp.seller_id, sum(sp.amount_paisa) as paid
    from public.seller_payments sp
    where sp.org_id = p_org and sp.voided_at is null
    group by sp.seller_id
  ), running as (
    select c.seller_id, c.bought_on, c.owed,
           sum(c.owed) over (partition by c.seller_id order by c.bought_on, c.created_at, c.id) as cum
    from credit c
  ), per_seller as (
    select r.seller_id, sum(r.owed) - coalesce(pd.paid, 0) as due,
           min(r.bought_on) filter (where r.cum > coalesce(pd.paid, 0)) as oldest
    from running r left join paid pd on pd.seller_id = r.seller_id
    group by r.seller_id, pd.paid
  )
  select ps.seller_id, s.name, s.phone, ps.due::bigint, ps.oldest
  from per_seller ps join public.part_sellers s on s.id = ps.seller_id
  where ps.due > 0
  order by ps.oldest, s.name, ps.seller_id
  limit 30 offset greatest(coalesce(p_offset, 0), 0);
$$;

create or replace function public.seller_dues_total(p_org uuid)
returns table (sellers integer, due_paisa bigint)
language sql stable security invoker set search_path = '' as $$
  with owed as (
    select p.seller_id, sum(p.cost_paisa - p.paid_now_paisa) as owed
    from public.part_purchases p where p.org_id = p_org and p.voided_at is null group by p.seller_id
  ), paid as (
    select sp.seller_id, sum(sp.amount_paisa) as paid
    from public.seller_payments sp where sp.org_id = p_org and sp.voided_at is null group by sp.seller_id
  ), due as (
    select o.seller_id, o.owed - coalesce(pd.paid, 0) as due from owed o left join paid pd on pd.seller_id = o.seller_id
  )
  select count(*) filter (where due > 0)::integer, coalesce(sum(due) filter (where due > 0), 0)::bigint from due;
$$;

-- One seller: what is owed now (0 for anyone who may not see money).
create or replace function public.seller_balance(p_seller uuid)
returns bigint language sql stable security invoker set search_path = '' as $$
  select coalesce((select sum(p.cost_paisa - p.paid_now_paisa) from public.part_purchases p
                   where p.seller_id = p_seller and p.voided_at is null), 0)
       - coalesce((select sum(sp.amount_paisa) from public.seller_payments sp
                   where sp.seller_id = p_seller and sp.voided_at is null), 0);
$$;

-- One seller's purchases and payments, newest first, 30 per page.
create or replace function public.seller_ledger(p_seller uuid, p_offset integer default 0)
returns table (kind text, id uuid, on_date date, created_at timestamptz, description text, qty numeric,
               amount_paisa bigint, paid_now_paisa bigint, method text, job_id uuid, job_number integer,
               voided boolean, void_reason text)
language sql stable security invoker set search_path = '' as $$
  select * from (
    select 'purchase'::text, p.id, p.bought_on, p.created_at, p.description, p.qty, p.cost_paisa, p.paid_now_paisa,
           p.method, p.job_id, j.number, p.voided_at is not null, p.void_reason
    from public.part_purchases p left join public.jobs j on j.id = p.job_id
    where p.seller_id = p_seller
    union all
    select 'payment'::text, sp.id, sp.paid_on, sp.created_at, sp.note, null::numeric, sp.amount_paisa, null::bigint,
           sp.method, null::uuid, null::integer, sp.voided_at is not null, sp.void_reason
    from public.seller_payments sp
    where sp.seller_id = p_seller
  ) x (kind, id, on_date, created_at, description, qty, amount_paisa, paid_now_paisa, method, job_id, job_number, voided, void_reason)
  order by x.on_date desc, x.created_at desc, x.id
  limit 30 offset greatest(coalesce(p_offset, 0), 0);
$$;

-- Cancel a purchase or a payment to a seller (owner/manager, with a reason; the trigger checks).
create or replace function public.void_seller_entry(p_kind text, p_id uuid, p_reason text)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if p_kind = 'purchase' then
    update public.part_purchases set void_reason = p_reason where id = p_id;
  elsif p_kind = 'payment' then
    update public.seller_payments set void_reason = p_reason where id = p_id;
  else
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
end $$;

revoke execute on function public.list_seller_dues(uuid, integer), public.seller_dues_total(uuid), public.seller_balance(uuid),
  public.seller_ledger(uuid, integer), public.void_seller_entry(text, uuid, text) from public, anon;
grant execute on function public.list_seller_dues(uuid, integer), public.seller_dues_total(uuid), public.seller_balance(uuid),
  public.seller_ledger(uuid, integer), public.void_seller_entry(text, uuid, text) to authenticated;
