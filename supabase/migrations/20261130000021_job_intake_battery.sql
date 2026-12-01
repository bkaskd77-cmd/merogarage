-- Foundations Part 2 follow-up (owner, 30 Nov 2026): battery health can also be written on the New job form,
-- like the kilometres. It is sent together with the new job, so it works offline too (the job waits on the phone).
-- sync_create_job from 20261129000017 with two optional inputs. Same name; the new inputs have defaults, so older
-- apps (and jobs waiting on their phones) still call it the old way.
drop function public.sync_create_job(uuid, uuid, uuid, text, int, timestamptz, uuid, text);
create function public.sync_create_job(
  p_id uuid, p_org uuid, p_asset uuid, p_complaint text,
  p_odometer_km int default null, p_promised_at timestamptz default null, p_assigned_to uuid default null, p_notes text default null,
  p_battery_soh int default null, p_battery_method text default null)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_customer uuid;
  v_rows int;
begin
  if p_id is null then raise exception 'id_required' using errcode = 'P0001'; end if;
  if exists (select 1 from public.jobs j where j.id = p_id) then return p_id; end if; -- already sent
  select a.customer_id into v_customer from public.assets a where a.id = p_asset and a.org_id = p_org;
  if v_customer is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  insert into public.jobs (id, org_id, asset_id, customer_id, complaint, odometer_km, promised_at, assigned_to, notes)
  values (p_id, p_org, p_asset, v_customer, p_complaint, p_odometer_km, p_promised_at, p_assigned_to, nullif(btrim(p_notes), ''))
  on conflict (id) do nothing;
  get diagnostics v_rows = row_count;
  -- The reading is extra: if it can't be kept (e.g. the vehicle is no longer an EV), the job still opens.
  if v_rows = 1 and p_battery_soh is not null then
    begin
      insert into public.battery_readings (org_id, job_id, soh_pct, method)
      values (p_org, p_id, p_battery_soh, coalesce(p_battery_method, 'vehicle_display'));
    exception when sqlstate 'P0001' or check_violation then
      null;
    end;
  end if;
  return p_id;
end $$;
revoke execute on function public.sync_create_job(uuid, uuid, uuid, text, int, timestamptz, uuid, text, int, text) from public, anon;
grant execute on function public.sync_create_job(uuid, uuid, uuid, text, int, timestamptz, uuid, text, int, text) to authenticated;
