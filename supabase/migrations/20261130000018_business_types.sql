-- Foundations Part 1 (F1): business types, verification, business details (docs/specs/foundations.md).
-- A business can switch on several types (garage, dealer service centre, used-vehicle dealer, parts seller,
-- fleet); each adds its own tabs later, data is never copied. Being visible to OTHER businesses needs our
-- team's check; a business always works for itself. Expand only: organizations.type stays for old apps.
-- Rules MUST match packages/core/src/business.ts.

create type public.business_type as enum ('garage', 'dealer_service', 'used_dealer', 'parts_seller', 'fleet');

-- ================================================================ types per business
create table public.business_types (
  org_id       uuid not null references public.organizations (id) on delete cascade,
  type         public.business_type not null,
  status       text not null default 'active' check (status in ('active', 'requested', 'suspended')),
  requested_by uuid references auth.users (id) on delete set null,
  requested_at timestamptz not null default now(),
  decided_by   uuid references auth.users (id) on delete set null,
  decided_at   timestamptz,
  note         text check (note is null or char_length(note) <= 200),
  primary key (org_id, type)
);
create index business_types_requested_by_idx on public.business_types (requested_by);
create index business_types_decided_by_idx on public.business_types (decided_by);
create index business_types_type_status_idx on public.business_types (type, status);

-- ================================================================ verification (visible to others)
alter table public.organizations add column verification_status text not null default 'unverified'
  check (verification_status in ('unverified', 'pending', 'verified', 'rejected', 'suspended'));
alter table public.organizations add column verified_at timestamptz;

-- What our team checked, by whom, when (never edited; a new check is a new row).
create table public.business_checks (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations (id) on delete cascade,
  kind       text not null check (kind in ('pan', 'shop_photo', 'brand_authorisation', 'visit', 'other')),
  result     text not null check (result in ('passed', 'failed')),
  note       text check (note is null or char_length(note) <= 300),
  checked_by text not null check (char_length(btrim(checked_by)) between 2 and 80), -- our team member's name
  checked_at timestamptz not null default now()
);
create index business_checks_org_idx on public.business_checks (org_id, checked_at desc);

-- PAN and VAT status: owners and managers only (for a sole trader the PAN is personal).
create table public.business_details (
  org_id         uuid primary key references public.organizations (id) on delete cascade,
  pan            text check (pan is null or pan ~ '^[0-9]{9}$'),
  vat_registered boolean not null default false,
  updated_by     uuid default auth.uid() references auth.users (id) on delete set null,
  updated_at     timestamptz not null default now()
);
create index business_details_updated_by_idx on public.business_details (updated_by);

-- ================================================================ helpers
-- Is this type switched on for the business? (for future module rules)
create or replace function private.org_has_type(p_org uuid, p_type public.business_type)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.business_types b where b.org_id = p_org and b.type = p_type and b.status = 'active');
$$;
revoke execute on function private.org_has_type(uuid, public.business_type) from public, anon;
grant execute on function private.org_has_type(uuid, public.business_type) to authenticated;

-- Every new garage gets the garage type (also keeps old app versions working: create_garage is unchanged).
create or replace function private.organizations_default_type()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.type = 'garage' then
    insert into public.business_types (org_id, type, status, requested_by) values (new.id, 'garage', 'active', new.created_by)
      on conflict do nothing;
  end if;
  return null;
end $$;
create trigger organizations_default_type after insert on public.organizations
  for each row execute function private.organizations_default_type();

insert into public.business_types (org_id, type, status, requested_by)
  select o.id, 'garage', 'active', o.created_by from public.organizations o where o.type = 'garage'
  on conflict do nothing;

create or replace function private.business_details_prepare()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_role(new.org_id, array['owner']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end $$;
create trigger business_details_prepare before insert or update on public.business_details
  for each row execute function private.business_details_prepare();

create or replace function private.business_details_audit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Which fields changed, never the PAN itself.
  perform private.write_audit(new.org_id, case when tg_op = 'INSERT' then 'create' else 'update' end, 'business_details', new.org_id,
    jsonb_build_object('pan_set', new.pan is not null, 'vat_registered', new.vat_registered));
  return null;
end $$;
create trigger business_details_audit after insert or update on public.business_details
  for each row execute function private.business_details_audit();

revoke execute on function private.organizations_default_type(), private.business_details_prepare(),
  private.business_details_audit() from public, anon, authenticated;

-- ================================================================ row-level security and grants
alter table public.business_types enable row level security;
alter table public.business_checks enable row level security;
alter table public.business_details enable row level security;
revoke all on public.business_types, public.business_checks, public.business_details from anon, authenticated;
grant select on public.business_types to authenticated;
grant select on public.business_checks to authenticated;
grant select, insert (org_id, pan, vat_registered), update (pan, vat_registered) on public.business_details to authenticated;

create policy business_types_select on public.business_types for select to authenticated
  using (org_id = any ((select private.my_org_ids())::uuid[]));
create policy business_checks_select on public.business_checks for select to authenticated
  using (private.has_role(org_id, array['owner', 'manager']::public.member_role[]));
create policy business_details_select on public.business_details for select to authenticated
  using (private.has_role(org_id, array['owner', 'manager']::public.member_role[]));
create policy business_details_insert on public.business_details for insert to authenticated
  with check (org_id = any ((select private.my_org_ids())::uuid[]));
create policy business_details_update on public.business_details for update to authenticated
  using (org_id = any ((select private.my_org_ids())::uuid[])) with check (org_id = any ((select private.my_org_ids())::uuid[]));

-- ================================================================ app functions
-- Owner switches on another business type: self-serve types at once, a dealer service centre waits for our check.
create or replace function public.request_business_type(p_org uuid, p_type public.business_type)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_status text := case when p_type = 'dealer_service' then 'requested' else 'active' end;
  v_now text;
begin
  if not private.has_role(p_org, array['owner']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select b.status into v_now from public.business_types b where b.org_id = p_org and b.type = p_type;
  if v_now is not null then return v_now; end if; -- already there (also a suspended one stays suspended)
  insert into public.business_types (org_id, type, status, requested_by) values (p_org, p_type, v_status, auth.uid());
  perform private.write_audit(p_org, 'request', 'business_type', p_org, jsonb_build_object('type', p_type, 'status', v_status));
  return v_status;
end $$;

-- Owner asks MeroGarage to verify the business (needs the PAN first). Our team decides; the app never can.
create or replace function public.request_verification(p_org uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_status text;
begin
  if not private.has_role(p_org, array['owner']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not exists (select 1 from public.business_details d where d.org_id = p_org and d.pan is not null) then
    raise exception 'pan_required' using errcode = 'P0001';
  end if;
  select o.verification_status into v_status from public.organizations o where o.id = p_org for update;
  if v_status not in ('unverified', 'rejected') then return v_status; end if;
  update public.organizations set verification_status = 'pending' where id = p_org;
  perform private.write_audit(p_org, 'request', 'verification', p_org, null);
  return 'pending';
end $$;

revoke execute on function public.request_business_type(uuid, public.business_type), public.request_verification(uuid) from public, anon;
grant execute on function public.request_business_type(uuid, public.business_type), public.request_verification(uuid) to authenticated;

-- ================================================================ our team only (service role / SQL editor)
-- Records a check and sets the result. Not callable by app users.
create or replace function private.admin_record_check(
  p_org uuid, p_kind text, p_result text, p_checked_by text, p_note text default null, p_decision text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.business_checks (org_id, kind, result, note, checked_by) values (p_org, p_kind, p_result, nullif(btrim(p_note), ''), btrim(p_checked_by));
  if p_decision is not null then
    if p_decision not in ('verified', 'rejected', 'suspended', 'unverified') then
      raise exception 'decision_invalid' using errcode = 'P0001';
    end if;
    update public.organizations
       set verification_status = p_decision, verified_at = case when p_decision = 'verified' then now() end
     where id = p_org;
  end if;
  perform private.write_audit(p_org, 'check', 'verification', p_org,
    jsonb_build_object('kind', p_kind, 'result', p_result, 'decision', p_decision, 'by', btrim(p_checked_by)));
end $$;

-- Decides a requested business type (e.g. dealer service centre after the brand papers were checked).
create or replace function private.admin_decide_type(p_org uuid, p_type public.business_type, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_status not in ('active', 'suspended') then raise exception 'decision_invalid' using errcode = 'P0001'; end if;
  update public.business_types set status = p_status, decided_at = now(), note = nullif(btrim(p_note), '')
   where org_id = p_org and type = p_type;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  perform private.write_audit(p_org, 'decide', 'business_type', p_org, jsonb_build_object('type', p_type, 'status', p_status));
end $$;

revoke execute on function private.admin_record_check(uuid, text, text, text, text, text),
  private.admin_decide_type(uuid, public.business_type, text, text) from public, anon, authenticated;
