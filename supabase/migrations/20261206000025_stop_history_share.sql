-- Foundations Part 4B: the owner stops sharing a vehicle's history with one garage (all open shares to it).
-- Same rules as withdraw_consent: the owner's own consents only; logged in the garage's audit trail.
create or replace function public.stop_history_share(p_global uuid, p_org uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_rows int;
begin
  if auth.uid() is null then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.owner_consents set withdrawn_at = now()
  where user_id = auth.uid() and global_vehicle_id = p_global and recipient_org_id = p_org
    and withdrawn_at is null and expires_at > now();
  get diagnostics v_rows = row_count;
  return v_rows;
end $$;
revoke execute on function public.stop_history_share(uuid, uuid) from public, anon;
grant execute on function public.stop_history_share(uuid, uuid) to authenticated;
