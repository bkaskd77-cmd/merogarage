-- Step 3 Part A: job cards (spec: docs/specs/step3-job-cards.md).
-- Status rules and money maths MUST match packages/core/src/jobs.ts (tested on both sides).
-- Totals, job numbers, version and approval fields are set by triggers; the app can't write them.

alter table public.assets add constraint assets_id_org_uq unique (id, org_id);

create type public.job_status as enum ('received', 'working', 'waiting_parts', 'ready', 'delivered', 'cancelled');

-- Per-garage job numbers (#1, #2 …). Written only by the jobs trigger.
create table public.job_counters (
  org_id  uuid primary key references public.organizations (id) on delete cascade,
  last_no integer not null default 0
);

create table public.jobs (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references public.organizations (id) on delete cascade,
  number           integer not null,
  asset_id         uuid not null,
  customer_id      uuid not null,
  status           public.job_status not null default 'received',
  odometer_km      integer check (odometer_km between 0 and 2000000),
  complaint        text not null check (char_length(btrim(complaint)) between 1 and 500),
  notes            text check (notes is null or char_length(notes) <= 1000),
  assigned_to      uuid references auth.users (id) on delete set null,
  promised_at      timestamptz,
  delivered_at     timestamptz,
  cancelled_at     timestamptz,
  subtotal_paisa   bigint not null default 0 check (subtotal_paisa >= 0),
  discount_paisa   bigint not null default 0 check (discount_paisa >= 0),
  total_paisa      bigint not null default 0 check (total_paisa >= 0),
  estimate_version integer not null default 1,
  approved_version integer,
  approved_at      timestamptz,
  approval_method  text check (approval_method in ('link', 'in_person')),
  created_by       uuid default auth.uid() references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (org_id, number),
  unique (id, org_id),
  foreign key (asset_id, org_id) references public.assets (id, org_id),
  foreign key (customer_id, org_id) references public.customers (id, org_id)
);
create index jobs_org_status_created_idx on public.jobs (org_id, status, created_at desc);
create index jobs_asset_org_idx on public.jobs (asset_id, org_id);
create index jobs_customer_org_idx on public.jobs (customer_id, org_id);
create index jobs_assigned_to_idx on public.jobs (assigned_to);
create index jobs_created_by_idx on public.jobs (created_by);

create table public.job_lines (
  id               uuid primary key default gen_random_uuid(),
  job_id           uuid not null,
  org_id           uuid not null,
  kind             text not null check (kind in ('labour', 'part', 'other')),
  description      text not null check (char_length(btrim(description)) between 1 and 120),
  qty              numeric(6, 2) not null check (qty > 0),
  unit_price_paisa bigint not null check (unit_price_paisa between 0 and 1000000000),
  line_total_paisa bigint not null default 0,
  position         integer not null default 0,
  created_by       uuid default auth.uid() references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  foreign key (job_id, org_id) references public.jobs (id, org_id) on delete cascade
);
create index job_lines_job_org_idx on public.job_lines (job_id, org_id);
create index job_lines_org_created_idx on public.job_lines (org_id, created_at desc);
create index job_lines_created_by_idx on public.job_lines (created_by);

-- Status changes and approvals (timeline, Today screen). Written only by triggers.
create table public.job_events (
  id      bigint generated always as identity primary key,
  job_id  uuid not null,
  org_id  uuid not null,
  kind    text not null check (kind in ('status', 'approval')),
  status  public.job_status,
  detail  jsonb,
  at      timestamptz not null default now(),
  by      uuid references auth.users (id) on delete set null,
  foreign key (job_id, org_id) references public.jobs (id, org_id) on delete cascade
);
create index job_events_job_org_idx on public.job_events (job_id, org_id, at);
create index job_events_org_at_idx on public.job_events (org_id, at desc);
create index job_events_by_idx on public.job_events (by);

-- ================================================================ rules
create or replace function private.can_move_job(p_from public.job_status, p_to public.job_status, p_role public.member_role)
returns boolean language sql immutable set search_path = '' as $$
  select case
    when p_role is null or p_from = p_to then false
    when p_from in ('received', 'working', 'waiting_parts', 'ready') then (p_to <> 'cancelled' or p_role in ('owner', 'manager'))
    else p_to = 'ready' and p_role in ('owner', 'manager')
  end;
$$;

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
    new.estimate_version := 1;
    new.approved_version := null;
    new.approved_at := null;
    new.approval_method := null;
    new.delivered_at := null;
    new.cancelled_at := null;
    new.created_by := auth.uid();
    return new;
  end if;

  -- UPDATE: identity never changes
  new.org_id := old.org_id;
  new.number := old.number;
  new.created_by := old.created_by;
  new.created_at := old.created_at;

  if new.status is distinct from old.status then
    if not private.can_move_job(old.status, new.status, v_role) then
      raise exception 'status_not_allowed' using errcode = '42501';
    end if;
    new.delivered_at := case when new.status = 'delivered' then now() end;
    new.cancelled_at := case when new.status = 'cancelled' then now() end;
  elsif old.status in ('delivered', 'cancelled')
        and (to_jsonb(new) - 'updated_at') is distinct from (to_jsonb(old) - 'updated_at') then
    raise exception 'job_closed' using errcode = 'P0001';
  else
    new.delivered_at := old.delivered_at;
    new.cancelled_at := old.cancelled_at;
  end if;

  -- money: subtotal comes from the lines trigger; discount is clamped; any total change = new estimate version
  if new.discount_paisa > new.subtotal_paisa then new.discount_paisa := new.subtotal_paisa; end if;
  new.total_paisa := new.subtotal_paisa - new.discount_paisa;
  new.estimate_version := old.estimate_version + case when new.total_paisa is distinct from old.total_paisa then 1 else 0 end;

  -- approval: only of the current version; never undone (a price change asks again)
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
create trigger jobs_before_write before insert or update on public.jobs
  for each row execute function private.jobs_before_write();
create trigger jobs_updated_at before update on public.jobs
  for each row execute function private.set_updated_at();

create or replace function private.jobs_after_write()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.job_events (job_id, org_id, kind, status, by) values (new.id, new.org_id, 'status', new.status, auth.uid());
  end if;
  if tg_op = 'UPDATE' and new.approved_version is distinct from old.approved_version then
    insert into public.job_events (job_id, org_id, kind, detail, by)
    values (new.id, new.org_id, 'approval',
            jsonb_build_object('version', new.approved_version, 'method', new.approval_method, 'total_paisa', new.total_paisa),
            auth.uid());
  end if;
  return null;
end $$;
create trigger jobs_after_write after insert or update on public.jobs
  for each row execute function private.jobs_after_write();

create or replace function private.job_lines_before_write()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_status public.job_status;
begin
  select j.status into v_status from public.jobs j where j.id = coalesce(new.job_id, old.job_id);
  if v_status in ('delivered', 'cancelled') then
    raise exception 'job_closed' using errcode = 'P0001';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  if tg_op = 'UPDATE' then
    new.job_id := old.job_id;
    new.org_id := old.org_id;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  else
    new.created_by := auth.uid();
  end if;
  new.description := btrim(new.description);
  new.line_total_paisa := round(new.qty * new.unit_price_paisa)::bigint;
  return new;
end $$;
create trigger job_lines_before_write before insert or update or delete on public.job_lines
  for each row execute function private.job_lines_before_write();
create trigger job_lines_updated_at before update on public.job_lines
  for each row execute function private.set_updated_at();

create or replace function private.job_lines_after_write()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_job uuid := coalesce(new.job_id, old.job_id);
begin
  update public.jobs j
  set subtotal_paisa = coalesce((select sum(l.line_total_paisa) from public.job_lines l where l.job_id = v_job), 0)
  where j.id = v_job;
  return null;
end $$;
create trigger job_lines_after_write after insert or update or delete on public.job_lines
  for each row execute function private.job_lines_after_write();

-- Audit: now also records deletes; computed money fields alone don't create entries (the line change is logged).
create or replace function private.audit_row()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_changed jsonb;
  n jsonb;
  o jsonb;
  v_action text := 'update';
begin
  if tg_op = 'INSERT' then
    perform private.write_audit(new.org_id, 'create', tg_table_name, new.id, null);
    return null;
  end if;
  if tg_op = 'DELETE' then
    perform private.write_audit(old.org_id, 'delete', tg_table_name, old.id, null);
    return null;
  end if;
  n := to_jsonb(new);
  o := to_jsonb(old);
  select coalesce(jsonb_agg(nk.key order by nk.key), '[]'::jsonb) into v_changed
  from jsonb_each(n) nk join jsonb_each(o) ok using (key)
  where nk.value is distinct from ok.value
    and nk.key not in ('updated_at', 'subtotal_paisa', 'total_paisa', 'estimate_version');
  if v_changed = '[]'::jsonb then return null; end if;
  if n ->> 'archived_at' is not null and o ->> 'archived_at' is null then v_action := 'archive';
  elsif n ->> 'revoked_at' is not null and o ->> 'revoked_at' is null then v_action := 'revoke';
  end if;
  perform private.write_audit(new.org_id, v_action, tg_table_name, new.id, jsonb_build_object('changed', v_changed));
  return null;
end $$;
create trigger jobs_audit after insert or update on public.jobs
  for each row execute function private.audit_row();
create trigger job_lines_audit after insert or update or delete on public.job_lines
  for each row execute function private.audit_row();

revoke execute on function private.jobs_before_write(), private.jobs_after_write(), private.job_lines_before_write(),
  private.job_lines_after_write(), private.can_move_job(public.job_status, public.job_status, public.member_role)
  from public, anon, authenticated;

-- ================================================================ row-level security
alter table public.job_counters enable row level security;
alter table public.jobs enable row level security;
alter table public.job_lines enable row level security;
alter table public.job_events enable row level security;

revoke all on public.job_counters, public.jobs, public.job_lines, public.job_events from anon, authenticated;
grant select on public.jobs, public.job_lines, public.job_events to authenticated;
grant insert (org_id, asset_id, customer_id, odometer_km, complaint, notes, assigned_to, promised_at) on public.jobs to authenticated;
grant update (customer_id, status, odometer_km, complaint, notes, assigned_to, promised_at, discount_paisa, approved_version)
  on public.jobs to authenticated;
grant insert (job_id, org_id, kind, description, qty, unit_price_paisa, position) on public.job_lines to authenticated;
grant update (kind, description, qty, unit_price_paisa, position) on public.job_lines to authenticated;
grant delete on public.job_lines to authenticated;

create policy jobs_select on public.jobs for select to authenticated
  using (org_id = any ((select private.my_org_ids())::uuid[]));
create policy jobs_insert on public.jobs for insert to authenticated
  with check (org_id = any ((select private.my_org_ids())::uuid[]));
create policy jobs_update on public.jobs for update to authenticated
  using (org_id = any ((select private.my_org_ids())::uuid[])) with check (org_id = any ((select private.my_org_ids())::uuid[]));
create policy job_lines_select on public.job_lines for select to authenticated
  using (org_id = any ((select private.my_org_ids())::uuid[]));
create policy job_lines_insert on public.job_lines for insert to authenticated
  with check (org_id = any ((select private.my_org_ids())::uuid[]));
create policy job_lines_update on public.job_lines for update to authenticated
  using (org_id = any ((select private.my_org_ids())::uuid[])) with check (org_id = any ((select private.my_org_ids())::uuid[]));
create policy job_lines_delete on public.job_lines for delete to authenticated
  using (org_id = any ((select private.my_org_ids())::uuid[]));
create policy job_events_select on public.job_events for select to authenticated
  using (org_id = any ((select private.my_org_ids())::uuid[]));
-- job_counters: RLS on, no policies → apps can't touch it.

-- ================================================================ price suggestions (security invoker: RLS applies)
-- This garage's past line items (last 12 months), newest first, with their last price.
create or replace function public.suggest_job_lines(p_org uuid, p_q text default '', p_limit int default 8)
returns table (description text, kind text, unit_price_paisa bigint)
language sql stable security invoker set search_path = '' as $$
  with q as (
    select replace(replace(replace(left(btrim(coalesce(p_q, '')), 60), '\', '\\'), '%', '\%'), '_', '\_') as s
  ),
  recent as (
    select distinct on (lower(l.description)) l.description, l.kind, l.unit_price_paisa, l.created_at
    from public.job_lines l, q
    where l.org_id = p_org
      and l.created_at > now() - interval '12 months'
      and (q.s = '' or l.description ilike q.s || '%' or l.description ilike '% ' || q.s || '%')
    order by lower(l.description), l.created_at desc
  )
  select r.description, r.kind, r.unit_price_paisa
  from recent r
  order by r.created_at desc
  limit least(greatest(coalesce(p_limit, 8), 1), 20);
$$;
revoke execute on function public.suggest_job_lines(uuid, text, int) from public, anon;
grant execute on function public.suggest_job_lines(uuid, text, int) to authenticated;
