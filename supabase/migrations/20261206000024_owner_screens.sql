-- Foundations Part 4B: two read helpers for the owner and garage screens. No new data, no new rights.
-- - my_vehicle_garages: the garages that have my vehicle under my phone (the only ones I can share with), and
--   until when I share with each.
-- - history_access: for a garage's own vehicle, until when an owner shares its history with this garage (or null).
--   Only a check, so it is not logged; reading the history itself (vehicle_history) is logged.

create or replace function public.my_vehicle_garages(p_global uuid)
returns table (org_id uuid, garage text, shared_until timestamptz)
language sql stable security definer set search_path = '' as $$
  select o.id, o.name,
         (select max(oc.expires_at) from public.owner_consents oc
          where oc.user_id = auth.uid() and oc.global_vehicle_id = p_global and oc.recipient_org_id = o.id
            and oc.withdrawn_at is null and oc.expires_at > now())
  from public.organizations o
  where exists (select 1 from public.owner_vehicles ov where ov.user_id = auth.uid() and ov.global_vehicle_id = p_global)
    and exists (select 1 from public.assets a join public.customers c on c.id = a.customer_id
                where a.org_id = o.id and a.global_vehicle_id = p_global and a.archived_at is null and c.phone = private.my_phone())
  order by o.name;
$$;

create or replace function public.history_access(p_org uuid, p_asset uuid)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select max(oc.expires_at) from public.owner_consents oc
  join public.assets a on a.id = p_asset and a.org_id = p_org and a.global_vehicle_id = oc.global_vehicle_id
  where private.is_member(p_org) and oc.recipient_org_id = p_org and oc.scope = 'vehicle_history'
    and oc.withdrawn_at is null and oc.expires_at > now();
$$;

revoke execute on function public.my_vehicle_garages(uuid), public.history_access(uuid, uuid) from public, anon;
grant execute on function public.my_vehicle_garages(uuid), public.history_access(uuid, uuid) to authenticated;
