-- Step 1: foundation. Organizations (garages), members with roles, staff invites, audit log.
-- Security model: every org-scoped table has RLS. Clients never get table-level write access
-- to sensitive tables; changes go through SECURITY DEFINER functions that check permissions.

-- ---------------------------------------------------------------- types
create type public.member_role as enum ('owner', 'manager', 'mechanic', 'cashier');
create type public.org_type as enum ('garage', 'fleet', 'dealer', 'distributor', 'partner');

-- ---------------------------------------------------------------- helpers
create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ---------------------------------------------------------------- tables
create table public.organizations (
  id            uuid primary key default gen_random_uuid(),
  type          public.org_type not null default 'garage',
  name          text not null check (char_length(name) between 2 and 80),
  phone         text not null check (phone ~ '^\+9779[678][0-9]{8}$'),
  district      text check (district is null or char_length(district) between 2 and 40),
  municipality  text check (municipality is null or char_length(municipality) between 2 and 60),
  ward          smallint check (ward is null or ward between 1 and 40),
  address       text check (address is null or char_length(address) <= 120),
  plan          text not null default 'starter',
  created_by    uuid not null references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create trigger organizations_updated_at before update on public.organizations
  for each row execute function public.set_updated_at();

-- Audit every direct profile edit (owners may update a few columns directly).
create or replace function public.audit_org_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_log (org_id, actor_id, action, entity, entity_id, diff)
  values (new.id, auth.uid(), 'update', 'organization', new.id,
          jsonb_build_object('name', new.name, 'phone_changed', new.phone is distinct from old.phone));
  return new;
end $$;

create table public.members (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations (id) on delete cascade,
  user_id       uuid not null references auth.users (id) on delete cascade,
  role          public.member_role not null,
  display_name  text check (display_name is null or char_length(display_name) <= 60),
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (org_id, user_id)
);
create index members_user_id_idx on public.members (user_id) where active;
create index members_org_id_idx on public.members (org_id);
create trigger members_updated_at before update on public.members
  for each row execute function public.set_updated_at();

-- Pending staff invites: a mechanic logs in with this phone number and accepts.
create table public.invites (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations (id) on delete cascade,
  phone         text not null check (phone ~ '^\+9779[678][0-9]{8}$'),
  role          public.member_role not null check (role <> 'owner'),
  display_name  text check (display_name is null or char_length(display_name) <= 60),
  invited_by    uuid not null references auth.users (id),
  expires_at    timestamptz not null default now() + interval '7 days',
  accepted_at   timestamptz,
  created_at    timestamptz not null default now()
);
create index invites_phone_idx on public.invites (phone) where accepted_at is null;
create index invites_org_id_idx on public.invites (org_id);

-- Append-only audit trail of sensitive actions.
create table public.audit_log (
  id          bigint generated always as identity primary key,
  org_id      uuid references public.organizations (id) on delete cascade,
  actor_id    uuid,
  action      text not null,
  entity      text not null,
  entity_id   uuid,
  diff        jsonb,
  at          timestamptz not null default now()
);
create index audit_log_org_at_idx on public.audit_log (org_id, at desc);

create trigger organizations_audit after update on public.organizations
  for each row execute function public.audit_org_update();

-- ---------------------------------------------------------------- permission helpers
-- SECURITY DEFINER so policies can call them without recursive RLS checks.
create or replace function public.is_member(p_org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.members m
    where m.org_id = p_org and m.user_id = auth.uid() and m.active
  );
$$;

create or replace function public.member_role_in(p_org uuid)
returns public.member_role language sql stable security definer set search_path = '' as $$
  select m.role from public.members m
  where m.org_id = p_org and m.user_id = auth.uid() and m.active;
$$;

create or replace function public.has_role(p_org uuid, p_roles public.member_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.member_role_in(p_org) = any (p_roles), false);
$$;

create or replace function public.write_audit(p_org uuid, p_action text, p_entity text, p_entity_id uuid, p_diff jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.audit_log (org_id, actor_id, action, entity, entity_id, diff)
  values (p_org, auth.uid(), p_action, p_entity, p_entity_id, p_diff);
$$;

-- ---------------------------------------------------------------- RLS
alter table public.organizations enable row level security;
alter table public.members       enable row level security;
alter table public.invites       enable row level security;
alter table public.audit_log     enable row level security;

-- Lock down defaults: no direct writes from clients; reads only through policies.
revoke all on public.organizations, public.members, public.invites, public.audit_log from anon, authenticated;
grant select on public.organizations, public.members, public.invites, public.audit_log to authenticated;
grant update (name, phone, district, municipality, ward, address) on public.organizations to authenticated;

create policy org_select on public.organizations for select to authenticated
  using (public.is_member(id));
create policy org_update on public.organizations for update to authenticated
  using (public.has_role(id, array['owner']::public.member_role[]))
  with check (public.has_role(id, array['owner']::public.member_role[]));

create policy members_select on public.members for select to authenticated
  using (public.is_member(org_id));

create policy invites_select on public.invites for select to authenticated
  using (public.has_role(org_id, array['owner','manager']::public.member_role[]));

create policy audit_select on public.audit_log for select to authenticated
  using (public.has_role(org_id, array['owner']::public.member_role[]));

-- ---------------------------------------------------------------- functions (the only write paths)
create or replace function public.create_garage(
  p_name text, p_phone text,
  p_district text default null, p_municipality text default null,
  p_ward smallint default null, p_address text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_org uuid;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  -- abuse guard: max 3 garages created per user
  if (select count(*) from public.organizations where created_by = v_uid) >= 3 then
    raise exception 'too_many_garages' using errcode = 'P0001';
  end if;
  insert into public.organizations (name, phone, district, municipality, ward, address, created_by)
  values (trim(p_name), p_phone, nullif(trim(p_district), ''), nullif(trim(p_municipality), ''), p_ward, nullif(trim(p_address), ''), v_uid)
  returning id into v_org;
  insert into public.members (org_id, user_id, role) values (v_org, v_uid, 'owner');
  perform public.write_audit(v_org, 'create', 'organization', v_org, jsonb_build_object('name', trim(p_name)));
  return v_org;
end $$;

create or replace function public.invite_member(p_org uuid, p_phone text, p_role public.member_role, p_display_name text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_actor public.member_role := public.member_role_in(p_org);
  v_id uuid;
begin
  if v_actor is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_role = 'owner' then raise exception 'owner_not_invitable' using errcode = 'P0001'; end if;
  if v_actor = 'manager' and p_role not in ('mechanic', 'cashier') then raise exception 'forbidden' using errcode = '42501'; end if;
  if v_actor not in ('owner', 'manager') then raise exception 'forbidden' using errcode = '42501'; end if;
  if (select count(*) from public.invites where org_id = p_org and accepted_at is null and expires_at > now()) >= 20 then
    raise exception 'too_many_open_invites' using errcode = 'P0001';
  end if;
  insert into public.invites (org_id, phone, role, display_name, invited_by)
  values (p_org, p_phone, p_role, nullif(trim(p_display_name), ''), auth.uid())
  returning id into v_id;
  perform public.write_audit(p_org, 'invite', 'member', v_id, jsonb_build_object('role', p_role));
  return v_id;
end $$;

-- The invited person logs in with the same phone number, then accepts.
create or replace function public.accept_invites()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_phone text;
  v_count integer := 0;
  r record;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select '+' || ltrim(u.phone, '+') into v_phone from auth.users u where u.id = v_uid and u.phone is not null and u.phone_confirmed_at is not null;
  if v_phone is null then return 0; end if;
  for r in
    select * from public.invites
    where phone = v_phone and accepted_at is null and expires_at > now()
    for update
  loop
    insert into public.members (org_id, user_id, role, display_name)
    values (r.org_id, v_uid, r.role, r.display_name)
    on conflict (org_id, user_id) do update set role = excluded.role, active = true
      where public.members.role <> 'owner';  -- an invite can never demote an owner
    update public.invites set accepted_at = now() where id = r.id;
    perform public.write_audit(r.org_id, 'accept_invite', 'member', r.id, jsonb_build_object('role', r.role));
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

create or replace function public.set_member_active(p_member uuid, p_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid;
  v_target public.member_role;
  v_actor public.member_role;
begin
  select org_id, role into v_org, v_target from public.members where id = p_member;
  if v_org is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  v_actor := public.member_role_in(v_org);
  if v_actor is null or v_actor not in ('owner', 'manager') then raise exception 'forbidden' using errcode = '42501'; end if;
  if v_actor = 'manager' and v_target not in ('mechanic', 'cashier') then raise exception 'forbidden' using errcode = '42501'; end if;
  if v_target = 'owner' and not p_active
     and (select count(*) from public.members where org_id = v_org and role = 'owner' and active) <= 1 then
    raise exception 'last_owner' using errcode = 'P0001';
  end if;
  update public.members set active = p_active where id = p_member;
  perform public.write_audit(v_org, case when p_active then 'activate' else 'deactivate' end, 'member', p_member, null);
end $$;

-- Only signed-in users may call the write functions; helpers stay private.
revoke execute on all functions in schema public from public, anon;
grant execute on function public.create_garage(text, text, text, text, smallint, text) to authenticated;
grant execute on function public.invite_member(uuid, text, public.member_role, text) to authenticated;
grant execute on function public.accept_invites() to authenticated;
grant execute on function public.set_member_active(uuid, boolean) to authenticated;
grant execute on function public.is_member(uuid), public.member_role_in(uuid), public.has_role(uuid, public.member_role[]) to authenticated;
revoke execute on function public.write_audit(uuid, text, text, uuid, jsonb) from authenticated;
