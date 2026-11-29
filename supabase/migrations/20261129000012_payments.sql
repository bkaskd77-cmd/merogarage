-- Step 4 Part A: payments and udharo (spec: docs/specs/step4-receipts-payments.md).
-- We only RECORD payments; no money moves through MeroGarage (rule 8).
-- Permission and limits MUST match packages/core/src/payments.ts.

-- ================================================================ garage setting
alter table public.organizations add column mechanics_take_payments boolean not null default false;
grant update (mechanics_take_payments) on public.organizations to authenticated; -- org_update policy: owner only

-- Owner, manager, cashier; mechanics only if the garage allows it.
create or replace function private.can_record_payment(p_org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(
    private.member_role_in(p_org) in ('owner', 'manager', 'cashier')
    or (private.member_role_in(p_org) = 'mechanic'
        and (select o.mechanics_take_payments from public.organizations o where o.id = p_org)),
    false);
$$;
revoke execute on function private.can_record_payment(uuid) from public, anon, authenticated;

-- ================================================================ jobs: paid and balance (server-calculated)
alter table public.jobs add column paid_paisa bigint not null default 0 check (paid_paisa >= 0);
alter table public.jobs add column balance_paisa bigint not null default 0;
create index jobs_dues_idx on public.jobs (org_id, delivered_at) where status = 'delivered' and balance_paisa > 0;

-- jobs_before_write from 20261129000007 with three changes: paid/balance, payments allowed on
-- closed jobs (udharo is often paid after delivery), and no cancelling while payments exist.
create or replace function private.jobs_before_write()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_role public.member_role := private.member_role_in(new.org_id);
begin
  if new.assigned_to is not null and not exists (
       select 1 from public.members m where m.org_id = new.org_id and m.user_id = new.assigned_to and m.active) then
    raise exception 'assignee_not_member' using errcode = 'P0001';
  end if;

  if tg_op = 'INSERT' then
    insert into public.job_counters (org_id, last_no) values (new.org_id, 1)
      on conflict (org_id) do update set last_no = public.job_counters.last_no + 1
      returning last_no into new.number;
    new.status := 'received';
    new.complaint := btrim(new.complaint);
    new.subtotal_paisa := 0;
    new.discount_paisa := 0;
    new.total_paisa := 0;
    new.paid_paisa := 0;
    new.balance_paisa := 0;
    new.estimate_version := 1;
    new.approved_version := null;
    new.approved_at := null;
    new.approval_method := null;
    new.delivered_at := null;
    new.cancelled_at := null;
    new.created_by := auth.uid();
    return new;
  end if;

  new.org_id := old.org_id;
  new.number := old.number;
  new.created_by := old.created_by;
  new.created_at := old.created_at;

  if new.status is distinct from old.status then
    if not private.can_move_job(old.status, new.status, v_role) then
      raise exception 'status_not_allowed' using errcode = '42501';
    end if;
    if new.status = 'cancelled' and new.paid_paisa > 0 then
      raise exception 'void_payments_first' using errcode = 'P0001';
    end if;
    new.delivered_at := case when new.status = 'delivered' then now() end;
    new.cancelled_at := case when new.status = 'cancelled' then now() end;
  elsif old.status in ('delivered', 'cancelled')
        and (to_jsonb(new) - 'updated_at' - 'paid_paisa' - 'balance_paisa')
            is distinct from (to_jsonb(old) - 'updated_at' - 'paid_paisa' - 'balance_paisa') then
    raise exception 'job_closed' using errcode = 'P0001';
  else
    new.delivered_at := old.delivered_at;
    new.cancelled_at := old.cancelled_at;
  end if;

  if new.discount_paisa > new.subtotal_paisa then new.discount_paisa := new.subtotal_paisa; end if;
  new.total_paisa := new.subtotal_paisa - new.discount_paisa;
  new.balance_paisa := new.total_paisa - new.paid_paisa; -- negative = paid more than the (reduced) total
  new.estimate_version := old.estimate_version + case when new.total_paisa is distinct from old.total_paisa then 1 else 0 end;

  if new.approved_version is distinct from old.approved_version then
    if new.approved_version is null or new.approved_version <> new.estimate_version or old.status not in ('received', 'working', 'waiting_parts', 'ready') then
      raise exception 'approval_version_mismatch' using errcode = 'P0001';
    end if;
    new.approved_at := now();
    new.approval_method := case when current_setting('app.approval_method', true) = 'link' then 'link' else 'in_person' end;
  else
    new.approved_at := old.approved_at;
    new.approval_method := old.approval_method;
  end if;
  return new;
end $$;

-- ================================================================ payments
create table public.payments (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations (id) on delete cascade,
  job_id       uuid not null,
  customer_id  uuid not null,
  amount_paisa bigint not null check (amount_paisa > 0 and amount_paisa <= 100000000000),
  method       text not null check (method in ('cash', 'qr', 'bank')),
  note         text check (note is null or char_length(note) <= 200),
  received_at  timestamptz not null default now(),
  received_by  uuid default auth.uid() references auth.users (id) on delete set null,
  voided_at    timestamptz,
  voided_by    uuid references auth.users (id) on delete set null,
  void_reason  text check (void_reason is null or char_length(btrim(void_reason)) between 3 and 200),
  created_at   timestamptz not null default now(),
  foreign key (job_id, org_id) references public.jobs (id, org_id) on delete cascade,
  foreign key (customer_id, org_id) references public.customers (id, org_id)
);
create index payments_job_org_idx on public.payments (job_id, org_id);
create index payments_customer_org_idx on public.payments (customer_id, org_id);
create index payments_org_received_idx on public.payments (org_id, received_at desc);
create index payments_received_by_idx on public.payments (received_by);
create index payments_voided_by_idx on public.payments (voided_by);

create or replace function private.payments_prepare()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_job public.jobs;
  v_reason text;
begin
  if tg_op = 'INSERT' then
    select * into v_job from public.jobs j where j.id = new.job_id and j.org_id = new.org_id for update;
    if v_job.id is null then raise exception 'not_found' using errcode = 'P0002'; end if;
    if not private.can_record_payment(new.org_id) then raise exception 'forbidden' using errcode = '42501'; end if;
    if v_job.status = 'cancelled' then raise exception 'job_closed' using errcode = 'P0001'; end if;
    if new.amount_paisa > v_job.balance_paisa then raise exception 'amount_over_balance' using errcode = 'P0001'; end if;
    new.customer_id := v_job.customer_id;
    new.note := nullif(btrim(new.note), '');
    new.received_at := now();
    new.received_by := auth.uid();
    new.created_at := now();
    new.voided_at := null;
    new.voided_by := null;
    new.void_reason := null;
    return new;
  end if;
  -- UPDATE = void (owner/manager, with a reason). Nothing else can change.
  if old.voided_at is not null then raise exception 'already_voided' using errcode = 'P0001'; end if;
  if not private.has_role(old.org_id, array['owner', 'manager']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  v_reason := btrim(new.void_reason);
  if v_reason is null or char_length(v_reason) < 3 then
    raise exception 'void_reason_required' using errcode = 'P0001';
  end if;
  new := old;
  new.voided_at := now();
  new.voided_by := auth.uid();
  new.void_reason := v_reason;
  return new;
end $$;
create trigger payments_prepare before insert or update on public.payments
  for each row execute function private.payments_prepare();

-- Keep the job's paid total in step with its (non-voided) payments.
create or replace function private.payments_after_write()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.jobs j
  set paid_paisa = coalesce((select sum(p.amount_paisa) from public.payments p where p.job_id = new.job_id and p.voided_at is null), 0)
  where j.id = new.job_id;
  return null;
end $$;
create trigger payments_after_write after insert or update on public.payments
  for each row execute function private.payments_after_write();
create trigger payments_audit after insert or update on public.payments
  for each row execute function private.audit_row();

revoke execute on function private.payments_prepare(), private.payments_after_write() from public, anon, authenticated;

alter table public.payments enable row level security;
revoke all on public.payments from anon, authenticated;
grant select on public.payments to authenticated;
grant insert (org_id, job_id, amount_paisa, method, note) on public.payments to authenticated;
grant update (void_reason) on public.payments to authenticated;
create policy payments_select on public.payments for select to authenticated
  using (org_id = any ((select private.my_org_ids())::uuid[]));
create policy payments_insert on public.payments for insert to authenticated
  with check (org_id = any ((select private.my_org_ids())::uuid[]));
create policy payments_update on public.payments for update to authenticated
  using (org_id = any ((select private.my_org_ids())::uuid[])) with check (org_id = any ((select private.my_org_ids())::uuid[]));

-- ================================================================ app functions (security invoker: RLS applies)
create or replace function public.void_payment(p_payment uuid, p_reason text)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  update public.payments set void_reason = p_reason where id = p_payment;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
end $$;

-- Customers with unpaid delivered jobs (udharo), oldest first. Paged, max 50.
create or replace function public.list_dues(p_org uuid, p_limit int default 20, p_offset int default 0)
returns table (customer_id uuid, customer_name text, customer_phone text, due_paisa bigint, jobs_count int, oldest_delivered_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  select c.id, c.name, c.phone, sum(j.balance_paisa)::bigint, count(*)::int, min(j.delivered_at)
  from public.jobs j
  join public.customers c on c.id = j.customer_id
  where j.org_id = p_org and j.status = 'delivered' and j.balance_paisa > 0
  group by c.id, c.name, c.phone
  order by min(j.delivered_at), c.id
  limit least(greatest(coalesce(p_limit, 20), 1), 50)
  offset least(greatest(coalesce(p_offset, 0), 0), 10000);
$$;

create or replace function public.dues_total(p_org uuid)
returns table (customers int, due_paisa bigint)
language sql stable security invoker set search_path = '' as $$
  select count(distinct j.customer_id)::int, coalesce(sum(j.balance_paisa), 0)::bigint
  from public.jobs j
  where j.org_id = p_org and j.status = 'delivered' and j.balance_paisa > 0;
$$;

revoke execute on function public.void_payment(uuid, text), public.list_dues(uuid, int, int), public.dues_total(uuid) from public, anon;
grant execute on function public.void_payment(uuid, text), public.list_dues(uuid, int, int), public.dues_total(uuid) to authenticated;

-- Existing jobs: fill balance (the trigger recalculates it from total and paid).
update public.jobs set balance_paisa = total_paisa - paid_paisa;

-- The garage-settings change is a money-control decision, so it goes into the audit trail too.
create or replace function private.audit_org_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_log (org_id, actor_id, action, entity, entity_id, diff)
  values (new.id, auth.uid(), 'update', 'organization', new.id,
          jsonb_build_object('name', new.name, 'phone_changed', new.phone is distinct from old.phone,
                             'mechanics_take_payments', new.mechanics_take_payments));
  return new;
end $$;
