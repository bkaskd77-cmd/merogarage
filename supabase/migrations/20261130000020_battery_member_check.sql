-- Foundations Part 2 fix: battery_readings_prepare (20261130000019) checked the job before the
-- row-level security check ran, so another business got "too_many_readings" etc. instead of "forbidden".
-- Membership is now checked first, so nothing about another business's job is revealed.
create or replace function private.battery_readings_prepare()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_status public.job_status;
  v_asset uuid;
  v_fuel text;
begin
  if not private.is_member(new.org_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  select j.status, j.asset_id into v_status, v_asset from public.jobs j
  where j.id = new.job_id and j.org_id = new.org_id for update; -- one count at a time per job
  if v_asset is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if v_status = 'cancelled' then raise exception 'job_closed' using errcode = 'P0001'; end if;
  select a.attributes ->> 'fuel' into v_fuel from public.assets a where a.id = v_asset;
  if v_fuel is null or v_fuel not in ('electric', 'hybrid') then
    raise exception 'no_drive_battery' using errcode = 'P0001';
  end if;
  if (select count(*) from public.battery_readings b where b.job_id = new.job_id) >= 5 then
    raise exception 'too_many_readings' using errcode = 'P0001';
  end if;
  new.asset_id := v_asset;
  new.device := nullif(btrim(new.device), '');
  new.read_by := auth.uid();
  new.read_at := now();
  return new;
end $$;
revoke execute on function private.battery_readings_prepare() from public, anon, authenticated;
