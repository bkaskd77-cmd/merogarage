-- Step 6 Part C: offline job cards (spec: docs/specs/step6-today-offline.md).
-- Changes made offline are sent later. Each one carries an id made on the phone, so sending the same change
-- twice (e.g. the answer was lost on a bad connection) never creates a second job or line. The server's
-- rules still win; refusals go back to the phone's "couldn't send" list. Expand only: older apps keep working.

grant insert (id) on public.jobs to authenticated;
grant insert (id) on public.job_lines to authenticated;

-- New job with the phone's id. The customer is the vehicle's owner on the server (it may have changed).
create or replace function public.sync_create_job(
  p_id uuid, p_org uuid, p_asset uuid, p_complaint text,
  p_odometer_km int default null, p_promised_at timestamptz default null, p_assigned_to uuid default null, p_notes text default null)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_customer uuid;
begin
  if p_id is null then raise exception 'id_required' using errcode = 'P0001'; end if;
  if exists (select 1 from public.jobs j where j.id = p_id) then return p_id; end if; -- already sent
  select a.customer_id into v_customer from public.assets a where a.id = p_asset and a.org_id = p_org;
  if v_customer is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  insert into public.jobs (id, org_id, asset_id, customer_id, complaint, odometer_km, promised_at, assigned_to, notes)
  values (p_id, p_org, p_asset, v_customer, p_complaint, p_odometer_km, p_promised_at, p_assigned_to, nullif(btrim(p_notes), ''))
  on conflict (id) do nothing;
  return p_id;
end $$;

-- New work/parts line with the phone's id.
create or replace function public.sync_add_line(
  p_id uuid, p_job uuid, p_kind text, p_description text, p_qty numeric, p_unit_price_paisa bigint, p_position int default 0)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_org uuid;
begin
  if p_id is null then raise exception 'id_required' using errcode = 'P0001'; end if;
  if exists (select 1 from public.job_lines l where l.id = p_id) then return p_id; end if; -- already sent
  select j.org_id into v_org from public.jobs j where j.id = p_job;
  if v_org is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  insert into public.job_lines (id, job_id, org_id, kind, description, qty, unit_price_paisa, position)
  values (p_id, p_job, v_org, p_kind, p_description, p_qty, p_unit_price_paisa, coalesce(p_position, 0))
  on conflict (id) do nothing;
  return p_id;
end $$;

-- Status change made on the phone from p_from to p_to. Sent again → no change. If someone else moved the
-- job meanwhile, it is refused ('status_changed') instead of moving it back.
create or replace function public.sync_set_status(p_job uuid, p_from public.job_status, p_to public.job_status)
returns public.job_status language plpgsql security invoker set search_path = '' as $$
declare
  v_now public.job_status;
begin
  select j.status into v_now from public.jobs j where j.id = p_job for update;
  if v_now is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if v_now = p_to then return v_now; end if;
  if v_now is distinct from p_from then raise exception 'status_changed' using errcode = 'P0001'; end if;
  update public.jobs set status = p_to where id = p_job;
  return p_to;
end $$;

revoke execute on function public.sync_create_job(uuid, uuid, uuid, text, int, timestamptz, uuid, text),
  public.sync_add_line(uuid, uuid, text, text, numeric, bigint, int),
  public.sync_set_status(uuid, public.job_status, public.job_status) from public, anon;
grant execute on function public.sync_create_job(uuid, uuid, uuid, text, int, timestamptz, uuid, text),
  public.sync_add_line(uuid, uuid, text, text, numeric, bigint, int),
  public.sync_set_status(uuid, public.job_status, public.job_status) to authenticated;
