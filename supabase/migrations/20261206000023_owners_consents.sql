-- Foundations Part 4A: vehicle owners and the consent ledger (spec: docs/specs/foundations.md, Part 4;
-- owner decisions 30 Nov and 6 Dec 2026). Database only; the owner screens come in Part 4B.
-- - A vehicle owner is a person who signs in with their own phone (same login, no business). The garages'
--   customer records stay the garages'; nothing here gives an owner read access to garage tables.
-- - Adding a vehicle: the owner types the plate; it is added only if a garage has that plate under the owner's
--   own (verified) phone. Guards against recycled phone numbers; at most 10 tries a day.
-- - The owner sees only jobs where they were the customer (their phone), at any garage. Never a previous owner's
--   jobs (those belong to another customer record).
-- - Consent ledger: only the owner gives a history-sharing consent, in the app, to a garage that has the vehicle
--   under the owner's phone; for a purpose; ends by itself (default 90 days, at most 1 year); withdraw any time;
--   every use is logged. Garage-recorded reminder consents stay in `consents` and are shown to the owner, who can
--   withdraw them.
-- - Shared history shows what was done (date, garage, km, work, parts, battery health), not prices.
-- Rules MUST match packages/core/src/consent.ts.

-- ================================================================ helpers
-- The signed-in person's verified phone in customer format (+977…). Null if not verified.
create or replace function private.my_phone()
returns text language sql stable security definer set search_path = '' as $$
  select '+' || u.phone from auth.users u
  where u.id = auth.uid() and u.phone is not null and u.phone_confirmed_at is not null;
$$;
revoke execute on function private.my_phone() from public, anon, authenticated;

-- Owners are found by phone across all garages.
create index customers_phone_idx on public.customers (phone) where archived_at is null;

-- ================================================================ owner's vehicles
create table public.owner_vehicles (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users (id) on delete cascade,
  global_vehicle_id uuid not null references public.global_vehicles (id) on delete cascade,
  claimed_at        timestamptz not null default now(),
  unique (user_id, global_vehicle_id)
);
create index owner_vehicles_global_idx on public.owner_vehicles (global_vehicle_id);

create table public.claim_attempts (
  id      bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  at      timestamptz not null default now(),
  matched boolean not null
);
create index claim_attempts_user_at_idx on public.claim_attempts (user_id, at desc);

-- 'claimed' | 'already' | 'no_match' | 'too_many'. The plate must be under the owner's own phone at some garage.
create or replace function public.claim_vehicle(p_plate text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_phone text := private.my_phone();
  v_key text := private.plate_key(btrim(coalesce(p_plate, '')));
  v_found int;
  v_new int;
begin
  if auth.uid() is null or v_phone is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if v_key is null then raise exception 'plate_invalid' using errcode = 'P0001'; end if;
  if (select count(*) from public.claim_attempts c where c.user_id = auth.uid() and c.at > now() - interval '1 day' and not c.matched) >= 10 then
    return 'too_many';
  end if;
  with found as (
    select distinct a.global_vehicle_id from public.assets a
    join public.customers c on c.id = a.customer_id
    where a.identifier_key = v_key and a.archived_at is null and c.archived_at is null and c.phone = v_phone
      and a.global_vehicle_id is not null
  ), ins as (
    insert into public.owner_vehicles (user_id, global_vehicle_id)
    select auth.uid(), f.global_vehicle_id from found f
    on conflict (user_id, global_vehicle_id) do nothing
    returning 1
  )
  select (select count(*) from found), (select count(*) from ins) into v_found, v_new;
  insert into public.claim_attempts (user_id, matched) values (auth.uid(), v_found > 0);
  return case when v_found = 0 then 'no_match' when v_new = 0 then 'already' else 'claimed' end;
end $$;

-- The owner removes a vehicle from their account (it stays at the garages, untouched). Ends its consents too.
create or replace function public.remove_my_vehicle(p_global uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.owner_consents set withdrawn_at = now()
  where user_id = auth.uid() and global_vehicle_id = p_global and withdrawn_at is null;
  delete from public.owner_vehicles where user_id = auth.uid() and global_vehicle_id = p_global;
end $$;

-- My vehicles, from the garages' records where I am the customer (my phone). Renewal dates included.
create or replace function public.my_vehicles()
returns table (global_vehicle_id uuid, plate text, attributes jsonb, garages int, last_job_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with mine as (
    select a.global_vehicle_id as gid, a.identifier_raw, a.attributes, a.org_id, a.updated_at
    from public.owner_vehicles ov
    join public.assets a on a.global_vehicle_id = ov.global_vehicle_id and a.archived_at is null
    join public.customers c on c.id = a.customer_id and c.phone = private.my_phone()
    where ov.user_id = auth.uid()
  ), g as (
    select m.gid, (array_agg(m.identifier_raw order by m.updated_at desc))[1] as plate,
           (array_agg(m.attributes order by m.updated_at desc))[1] as attrs, count(distinct m.org_id)::int as garages
    from mine m group by m.gid
  )
  select g.gid, g.plate, g.attrs, g.garages,
         (select max(j.created_at) from public.jobs j
          join public.assets a on a.id = j.asset_id and a.global_vehicle_id = g.gid
          join public.customers c on c.id = j.customer_id and c.phone = private.my_phone()) as last_job_at
  from g order by 5 desc nulls last;
$$;

-- My jobs for one of my vehicles, at any garage, only where I was the customer. Newest first, paged.
create or replace function public.my_vehicle_jobs(p_global uuid, p_limit int default 20, p_offset int default 0)
returns table (garage text, garage_phone text, number int, status public.job_status, complaint text, odometer_km int,
               created_at timestamptz, delivered_at timestamptz, total_paisa bigint, balance_paisa bigint,
               receipt_fy int, receipt_no int)
language sql stable security definer set search_path = '' as $$
  select o.name, o.phone, j.number, j.status, j.complaint, j.odometer_km, j.created_at, j.delivered_at,
         j.total_paisa, j.balance_paisa, d.fiscal_year, d.number
  from public.jobs j
  join public.assets a on a.id = j.asset_id
  join public.customers c on c.id = j.customer_id
  join public.organizations o on o.id = j.org_id
  left join public.documents d on d.id = j.receipt_doc_id and d.status = 'issued'
  where a.global_vehicle_id = p_global
    and c.phone = private.my_phone()
    and exists (select 1 from public.owner_vehicles ov where ov.user_id = auth.uid() and ov.global_vehicle_id = p_global)
  order by j.created_at desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50) offset greatest(coalesce(p_offset, 0), 0);
$$;

-- ================================================================ consent ledger
create table public.owner_consents (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users (id) on delete cascade,             -- who gave it
  global_vehicle_id uuid not null references public.global_vehicles (id) on delete cascade, -- about what
  recipient_org_id  uuid not null references public.organizations (id) on delete cascade,  -- to whom
  scope             text not null default 'vehicle_history' check (scope in ('vehicle_history')), -- what data
  purpose           text not null check (purpose in ('service', 'sale', 'loan', 'insurance', 'other')), -- why
  granted_at        timestamptz not null default now(),
  expires_at        timestamptz not null,                                                   -- until when
  withdrawn_at      timestamptz,
  check (expires_at > granted_at and expires_at <= granted_at + interval '366 days')
);
create index owner_consents_recipient_idx on public.owner_consents (recipient_org_id, global_vehicle_id);
create index owner_consents_user_idx on public.owner_consents (user_id, global_vehicle_id);

-- Every use of a consent (each time shared data is read).
create table public.consent_uses (
  id         bigint generated always as identity primary key,
  consent_id uuid not null references public.owner_consents (id) on delete cascade,
  org_id     uuid not null references public.organizations (id) on delete cascade,
  used_by    uuid references auth.users (id) on delete set null,
  used_at    timestamptz not null default now(),
  what       text not null,
  rows_shown int not null
);
create index consent_uses_consent_idx on public.consent_uses (consent_id, used_at desc);
create index consent_uses_org_idx on public.consent_uses (org_id, used_at desc);
create index consent_uses_used_by_idx on public.consent_uses (used_by);

-- Only the owner, in the app; only to a garage that has this vehicle under the owner's phone (it is servicing it).
create or replace function public.grant_history_share(p_global uuid, p_org uuid, p_purpose text default 'service', p_days int default 90)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if auth.uid() is null or private.my_phone() is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if not exists (select 1 from public.owner_vehicles ov where ov.user_id = auth.uid() and ov.global_vehicle_id = p_global) then
    raise exception 'not_your_vehicle' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.assets a join public.customers c on c.id = a.customer_id
                 where a.org_id = p_org and a.global_vehicle_id = p_global and a.archived_at is null and c.phone = private.my_phone()) then
    raise exception 'not_your_garage' using errcode = 'P0001';
  end if;
  if p_days is null or p_days not between 1 and 365 then raise exception 'days_invalid' using errcode = 'P0001'; end if;
  insert into public.owner_consents (user_id, global_vehicle_id, recipient_org_id, purpose, expires_at)
  values (auth.uid(), p_global, p_org, coalesce(p_purpose, 'service'), now() + make_interval(days => p_days))
  returning id into v_id;
  return v_id;
end $$;

-- 'withdrawn' | 'already'. The owner's own consents only.
create or replace function public.withdraw_consent(p_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_rows int;
begin
  if auth.uid() is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if not exists (select 1 from public.owner_consents c where c.id = p_id and c.user_id = auth.uid()) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  update public.owner_consents set withdrawn_at = now() where id = p_id and user_id = auth.uid() and withdrawn_at is null;
  get diagnostics v_rows = row_count;
  return case when v_rows = 1 then 'withdrawn' else 'already' end;
end $$;

-- The owner can also stop a garage's reminders (consent the garage recorded in person, under the owner's phone).
create or replace function public.withdraw_reminder_consent(p_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_rows int;
begin
  if auth.uid() is null or private.my_phone() is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if not exists (select 1 from public.consents x join public.customers c on c.id = x.customer_id
                 where x.id = p_id and x.scope = 'reminders' and c.phone = private.my_phone()) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  update public.consents set revoked_at = now() where id = p_id and revoked_at is null;
  get diagnostics v_rows = row_count;
  return case when v_rows = 1 then 'withdrawn' else 'already' end;
end $$;

-- Everything I agreed to: my history shares (with how often each was used) and the garages' reminder consents.
create or replace function public.my_consents()
returns table (id uuid, kind text, garage text, plate text, purpose text, granted_at timestamptz, expires_at timestamptz,
               withdrawn_at timestamptz, uses int, last_used_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select oc.id, 'vehicle_history', o.name,
         (select a.identifier_raw from public.assets a where a.org_id = oc.recipient_org_id and a.global_vehicle_id = oc.global_vehicle_id
          order by a.updated_at desc limit 1),
         oc.purpose, oc.granted_at, oc.expires_at, oc.withdrawn_at,
         (select count(*)::int from public.consent_uses u where u.consent_id = oc.id),
         (select max(u.used_at) from public.consent_uses u where u.consent_id = oc.id)
  from public.owner_consents oc join public.organizations o on o.id = oc.recipient_org_id
  where oc.user_id = auth.uid()
  union all
  select x.id, 'reminders', o.name, null, null, x.granted_at, null, x.revoked_at, null, null
  from public.consents x
  join public.customers c on c.id = x.customer_id
  join public.organizations o on o.id = x.org_id
  where x.scope = 'reminders' and c.phone = private.my_phone() and c.archived_at is null
  order by 6 desc;
$$;

-- ================================================================ the first use: a garage reads a vehicle's history
-- For a garage (member) and its own vehicle: the other garages' jobs of every owner who shares this vehicle's
-- history with this garage right now (not withdrawn, not expired). Each owner's own jobs only (their phone), so a
-- previous owner's jobs never appear. What was done, not prices. Every call is logged per consent.
create or replace function public.vehicle_history(p_org uuid, p_asset uuid)
returns table (garage text, done_at timestamptz, odometer_km int, complaint text, status public.job_status,
               work jsonb, battery_soh smallint, shared_until timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_global uuid;
  c record;
  v_rows int;
begin
  if not private.is_member(p_org) then raise exception 'forbidden' using errcode = '42501'; end if;
  select a.global_vehicle_id into v_global from public.assets a where a.id = p_asset and a.org_id = p_org;
  if v_global is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  for c in
    -- one consent per owner (the one lasting longest), so a renewed consent never shows a job twice
    select distinct on (oc.user_id) oc.id, oc.expires_at, '+' || u.phone as phone from public.owner_consents oc
    join auth.users u on u.id = oc.user_id and u.phone is not null and u.phone_confirmed_at is not null
    where oc.recipient_org_id = p_org and oc.global_vehicle_id = v_global and oc.scope = 'vehicle_history'
      and oc.withdrawn_at is null and oc.expires_at > now()
    order by oc.user_id, oc.expires_at desc
  loop
    return query
      select o.name, coalesce(j.delivered_at, j.created_at), j.odometer_km, j.complaint, j.status,
             coalesce((select jsonb_agg(jsonb_build_object('kind', l.kind, 'description', l.description, 'qty', l.qty,
                                                           'part_source', l.part_source) order by l.position, l.created_at)
                       from public.job_lines l where l.job_id = j.id), '[]'::jsonb),
             (select b.soh_pct from public.battery_readings b where b.job_id = j.id order by b.read_at desc limit 1),
             c.expires_at
      from public.jobs j
      join public.assets a on a.id = j.asset_id and a.global_vehicle_id = v_global
      join public.customers cu on cu.id = j.customer_id and cu.phone = c.phone
      join public.organizations o on o.id = j.org_id
      where j.org_id <> p_org and j.status <> 'cancelled'
      order by j.created_at desc
      limit 50;
    get diagnostics v_rows = row_count;
    insert into public.consent_uses (consent_id, org_id, used_by, what, rows_shown) values (c.id, p_org, auth.uid(), 'vehicle_history', v_rows);
  end loop;
end $$;

-- ================================================================ security
alter table public.owner_vehicles enable row level security;
alter table public.claim_attempts enable row level security;
alter table public.owner_consents enable row level security;
alter table public.consent_uses enable row level security;
revoke all on public.owner_vehicles, public.claim_attempts, public.owner_consents, public.consent_uses from anon, authenticated;
-- No direct access: owners and garages use the functions above, which check who is asking.

revoke execute on function public.claim_vehicle(text), public.remove_my_vehicle(uuid), public.my_vehicles(),
  public.my_vehicle_jobs(uuid, int, int), public.grant_history_share(uuid, uuid, text, int), public.withdraw_consent(uuid),
  public.withdraw_reminder_consent(uuid), public.my_consents(), public.vehicle_history(uuid, uuid) from public, anon;
grant execute on function public.claim_vehicle(text), public.remove_my_vehicle(uuid), public.my_vehicles(),
  public.my_vehicle_jobs(uuid, int, int), public.grant_history_share(uuid, uuid, text, int), public.withdraw_consent(uuid),
  public.withdraw_reminder_consent(uuid), public.my_consents(), public.vehicle_history(uuid, uuid) to authenticated;

-- Consents are evidence: given and withdrawn are written to the recipient garage's audit trail (no personal data).
create or replace function private.owner_consents_audit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform private.write_audit(new.recipient_org_id, 'consent_grant', 'owner_consents', new.id,
                                jsonb_build_object('scope', new.scope, 'purpose', new.purpose, 'expires_at', new.expires_at));
  elsif new.withdrawn_at is not null and old.withdrawn_at is null then
    perform private.write_audit(new.recipient_org_id, 'consent_withdraw', 'owner_consents', new.id, null);
  end if;
  return null;
end $$;
create trigger owner_consents_audit after insert or update on public.owner_consents
  for each row execute function private.owner_consents_audit();
revoke execute on function private.owner_consents_audit() from public, anon, authenticated;
