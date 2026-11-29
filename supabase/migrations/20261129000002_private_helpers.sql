-- Step 1 hardening (Supabase security advisor, lint 0029):
-- move internal helpers and trigger functions out of the API-exposed `public` schema into
-- `private`, so they are no longer callable as /rest/v1/rpc endpoints. Policies keep working
-- (they reference functions by OID). Functions that call helpers by name are re-created.
-- Intentionally callable RPCs remain: create_garage, invite_member, accept_invites, set_member_active.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

alter function public.is_member(uuid) set schema private;
alter function public.member_role_in(uuid) set schema private;
alter function public.has_role(uuid, public.member_role[]) set schema private;
alter function public.write_audit(uuid, text, text, uuid, jsonb) set schema private;
alter function public.set_updated_at() set schema private;
alter function public.audit_org_update() set schema private;

revoke execute on all functions in schema private from public, anon, authenticated;
-- RLS policies run as the signed-in user, so they need these three read-only helpers.
grant execute on function private.is_member(uuid), private.member_role_in(uuid),
  private.has_role(uuid, public.member_role[]) to authenticated;

create or replace function private.has_role(p_org uuid, p_roles public.member_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(private.member_role_in(p_org) = any (p_roles), false);
$$;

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
  if (select count(*) from public.organizations where created_by = v_uid) >= 3 then
    raise exception 'too_many_garages' using errcode = 'P0001';
  end if;
  insert into public.organizations (name, phone, district, municipality, ward, address, created_by)
  values (trim(p_name), p_phone, nullif(trim(p_district), ''), nullif(trim(p_municipality), ''), p_ward, nullif(trim(p_address), ''), v_uid)
  returning id into v_org;
  insert into public.members (org_id, user_id, role) values (v_org, v_uid, 'owner');
  perform private.write_audit(v_org, 'create', 'organization', v_org, jsonb_build_object('name', trim(p_name)));
  return v_org;
end $$;

create or replace function public.invite_member(p_org uuid, p_phone text, p_role public.member_role, p_display_name text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_actor public.member_role := private.member_role_in(p_org);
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
  perform private.write_audit(p_org, 'invite', 'member', v_id, jsonb_build_object('role', p_role));
  return v_id;
end $$;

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
    perform private.write_audit(r.org_id, 'accept_invite', 'member', r.id, jsonb_build_object('role', r.role));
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
  v_actor := private.member_role_in(v_org);
  if v_actor is null or v_actor not in ('owner', 'manager') then raise exception 'forbidden' using errcode = '42501'; end if;
  if v_actor = 'manager' and v_target not in ('mechanic', 'cashier') then raise exception 'forbidden' using errcode = '42501'; end if;
  if v_target = 'owner' and not p_active
     and (select count(*) from public.members where org_id = v_org and role = 'owner' and active) <= 1 then
    raise exception 'last_owner' using errcode = 'P0001';
  end if;
  update public.members set active = p_active where id = p_member;
  perform private.write_audit(v_org, case when p_active then 'activate' else 'deactivate' end, 'member', p_member, null);
end $$;
