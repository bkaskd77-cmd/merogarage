-- Foundations Part 2 (spec: docs/specs/foundations.md, Part 2): structured capture and vehicle identity.
-- 1) Vehicles: optional chassis number (F4) and "hybrid" fuel. The cross-garage vehicle record keeps the chassis,
--    so a vehicle stays the same vehicle when its plate changes (embossed plates, transfers). Still no personal
--    data there and still unreadable by apps (sharing comes only with the owner's consent, Part 4).
-- 2) Part lines: where the part came from, optional seller / brand / part number (F6).
-- 3) Battery health readings on EV and hybrid jobs: asked, may be skipped (F6).
-- Expand only: older app versions keep working. Rules MUST match packages/core/src/capture.ts.

-- ================================================================ 1. chassis number + hybrid
-- Chassis number → stored form (null if it can't be one). Same as chassisKey() in packages/core.
create or replace function private.chassis_key(p text)
returns text language sql immutable set search_path = '' as $$
  select case when s ~ '^[A-Za-z0-9]{6,20}$' then upper(s) end
  from (select regexp_replace(translate(coalesce(p, ''), '०१२३४५६७८९', '0123456789'), '[\s./-]', '', 'g') as s) x;
$$;
revoke execute on function private.chassis_key(text) from public, anon;
grant execute on function private.chassis_key(text) to authenticated;

alter table public.global_vehicles add column chassis_key text check (chassis_key ~ '^[A-Z0-9]{6,20}$');
create unique index global_vehicles_chassis_uq on public.global_vehicles (chassis_key);
-- plate_key now means "plate last seen". One plate-only record per plate; a record known by chassis may share a plate.
create unique index global_vehicles_plate_only_uq on public.global_vehicles (plate_key) where chassis_key is null;
create index global_vehicles_plate_idx on public.global_vehicles (plate_key);
alter table public.global_vehicles drop constraint global_vehicles_plate_key_key;

-- Which cross-garage vehicle is this? The chassis wins; else the plate (a plate-only record first, else the
-- newest record seen with this plate). A plate-only record that gets its first chassis keeps its id.
create or replace function private.link_global_vehicle(p_plate_key text, p_chassis_key text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  g uuid;
begin
  if p_chassis_key is not null then
    select v.id into g from public.global_vehicles v where v.chassis_key = p_chassis_key;
    if g is not null then
      update public.global_vehicles set plate_key = p_plate_key where id = g and plate_key is distinct from p_plate_key;
      return g;
    end if;
    select v.id into g from public.global_vehicles v where v.plate_key = p_plate_key and v.chassis_key is null for update;
    if g is not null then
      update public.global_vehicles set chassis_key = p_chassis_key where id = g;
      return g;
    end if;
    insert into public.global_vehicles (plate_key, chassis_key) values (p_plate_key, p_chassis_key)
      on conflict (chassis_key) do nothing returning id into g;
    if g is null then select v.id into g from public.global_vehicles v where v.chassis_key = p_chassis_key; end if;
    return g;
  end if;
  select v.id into g from public.global_vehicles v where v.plate_key = p_plate_key
    order by (v.chassis_key is null) desc, v.created_at desc limit 1;
  if g is not null then return g; end if;
  insert into public.global_vehicles (plate_key) values (p_plate_key)
    on conflict (plate_key) where chassis_key is null do nothing returning id into g;
  if g is null then select v.id into g from public.global_vehicles v where v.plate_key = p_plate_key and v.chassis_key is null; end if;
  return g;
end $$;
revoke execute on function private.link_global_vehicle(text, text) from public, anon, authenticated;

-- assets_prepare from 20261129000015 with: chassis_no (normalised; kept when an older app leaves it out,
-- a JSON null removes it), "hybrid" fuel, and the cross-garage link by chassis or plate.
create or replace function private.assets_prepare()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  a jsonb;
  k text;
  v_chassis text;
begin
  if tg_op = 'UPDATE' and new.archived_at is distinct from old.archived_at
     and not private.has_role(old.org_id, array['owner', 'manager']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  new.identifier_raw := btrim(new.identifier_raw);
  if new.asset_type = 'vehicle' then
    foreach k in array array['bluebook_expiry', 'insurance_expiry', 'chassis_no'] loop
      if tg_op = 'UPDATE' and not (new.attributes ? k) and (old.attributes ? k) then
        new.attributes := new.attributes || jsonb_build_object(k, old.attributes -> k);
      end if;
      if new.attributes -> k = 'null'::jsonb then new.attributes := new.attributes - k; end if;
    end loop;
    if new.attributes ? 'chassis_no' then
      if jsonb_typeof(new.attributes -> 'chassis_no') = 'string' then
        v_chassis := private.chassis_key(new.attributes ->> 'chassis_no');
      end if;
      if v_chassis is null then raise exception 'attributes_invalid' using errcode = 'P0001'; end if;
      new.attributes := jsonb_set(new.attributes, '{chassis_no}', to_jsonb(v_chassis));
    end if;
    a := new.attributes;
    new.identifier_key := private.plate_key(new.identifier_raw);
    if new.identifier_key is null then
      raise exception 'plate_invalid' using errcode = 'P0001';
    end if;
    if exists (select 1 from jsonb_object_keys(a) as x(key)
               where x.key not in ('kind', 'fuel', 'make', 'model', 'bluebook_expiry', 'insurance_expiry', 'chassis_no'))
       or coalesce(a ->> 'kind', '') not in ('two_wheeler', 'car', 'other')
       or coalesce(a ->> 'fuel', '') not in ('petrol', 'electric', 'diesel', 'hybrid')
       or (a -> 'make' is not null and (jsonb_typeof(a -> 'make') <> 'string' or char_length(btrim(a ->> 'make')) not between 1 and 40))
       or (a -> 'model' is not null and (jsonb_typeof(a -> 'model') <> 'string' or char_length(btrim(a ->> 'model')) not between 1 and 60))
       or exists (select 1 from unnest(array['bluebook_expiry', 'insurance_expiry']) as d(key)
                  where a ? d.key
                    and (jsonb_typeof(a -> d.key) <> 'string'
                         or private.try_date(a ->> d.key) is null
                         or private.try_date(a ->> d.key) not between date '2015-01-01' and private.nepal_today() + 1095))
    then
      raise exception 'attributes_invalid' using errcode = 'P0001';
    end if;
    if tg_op = 'INSERT' or new.identifier_key is distinct from old.identifier_key
       or (new.attributes ->> 'chassis_no') is distinct from (old.attributes ->> 'chassis_no') then
      new.global_vehicle_id := private.link_global_vehicle(new.identifier_key, v_chassis);
    end if;
  end if;
  return new;
end $$;

-- ================================================================ 2. part source on part lines
alter table public.job_lines
  add column part_source text check (part_source in ('genuine_dealer', 'local_seller', 'customer_brought', 'used', 'unknown')),
  add column seller_name text check (char_length(seller_name) between 1 and 80),
  add column part_brand  text check (char_length(part_brand) between 1 and 40),
  add column part_number text check (char_length(part_number) between 1 and 40);

-- job_lines_before_write from 20261129000007 with: part details trimmed, kept on part lines only, and the
-- seller only where it makes sense (genuine from dealer, local seller, used).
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
  if new.kind = 'part' then
    new.seller_name := nullif(btrim(new.seller_name), '');
    new.part_brand := nullif(btrim(new.part_brand), '');
    new.part_number := nullif(btrim(new.part_number), '');
    if new.part_source is null or new.part_source not in ('genuine_dealer', 'local_seller', 'used') then
      new.seller_name := null;
    end if;
  else
    new.part_source := null;
    new.seller_name := null;
    new.part_brand := null;
    new.part_number := null;
  end if;
  return new;
end $$;

grant insert (part_source, seller_name, part_brand, part_number) on public.job_lines to authenticated;
grant update (part_source, seller_name, part_brand, part_number) on public.job_lines to authenticated;

-- sync_add_line from 20261129000017 with the part details. Same name; the new inputs have defaults, so
-- older apps (and changes waiting on their phones) still call it the old way.
drop function public.sync_add_line(uuid, uuid, text, text, numeric, bigint, int);
create function public.sync_add_line(
  p_id uuid, p_job uuid, p_kind text, p_description text, p_qty numeric, p_unit_price_paisa bigint, p_position int default 0,
  p_part_source text default null, p_seller_name text default null, p_part_brand text default null, p_part_number text default null)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_org uuid;
begin
  if p_id is null then raise exception 'id_required' using errcode = 'P0001'; end if;
  if exists (select 1 from public.job_lines l where l.id = p_id) then return p_id; end if; -- already sent
  select j.org_id into v_org from public.jobs j where j.id = p_job;
  if v_org is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  insert into public.job_lines (id, job_id, org_id, kind, description, qty, unit_price_paisa, position,
                                part_source, seller_name, part_brand, part_number)
  values (p_id, p_job, v_org, p_kind, p_description, p_qty, p_unit_price_paisa, coalesce(p_position, 0),
          p_part_source, p_seller_name, p_part_brand, p_part_number)
  on conflict (id) do nothing;
  return p_id;
end $$;
revoke execute on function public.sync_add_line(uuid, uuid, text, text, numeric, bigint, int, text, text, text, text) from public, anon;
grant execute on function public.sync_add_line(uuid, uuid, text, text, numeric, bigint, int, text, text, text, text) to authenticated;

-- ================================================================ 3. battery health readings
create table public.battery_readings (
  id       uuid primary key default gen_random_uuid(),
  org_id   uuid not null references public.organizations (id) on delete cascade,
  job_id   uuid not null,
  asset_id uuid not null,
  soh_pct  smallint not null check (soh_pct between 1 and 100),
  method   text not null check (method in ('vehicle_display', 'bms_app', 'tester')),
  device   text check (char_length(device) between 1 and 60),
  read_by  uuid default auth.uid() references auth.users (id) on delete set null,
  read_at  timestamptz not null default now(),
  foreign key (job_id, org_id) references public.jobs (id, org_id) on delete cascade,
  foreign key (asset_id, org_id) references public.assets (id, org_id) on delete cascade
);
create index battery_readings_asset_idx on public.battery_readings (asset_id, org_id, read_at desc);
create index battery_readings_job_idx on public.battery_readings (job_id, org_id);
create index battery_readings_read_by_idx on public.battery_readings (read_by);

-- The vehicle comes from the job; only EVs and hybrids; at most 5 per job; who and when are set here.
create or replace function private.battery_readings_prepare()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_status public.job_status;
  v_asset uuid;
  v_fuel text;
begin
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
create trigger battery_readings_prepare before insert on public.battery_readings
  for each row execute function private.battery_readings_prepare();
create trigger battery_readings_audit after insert or delete on public.battery_readings
  for each row execute function private.audit_row();
revoke execute on function private.battery_readings_prepare() from public, anon, authenticated;

alter table public.battery_readings enable row level security;
revoke all on public.battery_readings from anon, authenticated;
grant select, delete on public.battery_readings to authenticated;
grant insert (id, org_id, job_id, soh_pct, method, device) on public.battery_readings to authenticated;
create policy battery_readings_select on public.battery_readings for select to authenticated
  using (org_id = any ((select private.my_org_ids())::uuid[]));
create policy battery_readings_insert on public.battery_readings for insert to authenticated
  with check (org_id = any ((select private.my_org_ids())::uuid[]));
-- A wrong reading is removed by the owner or manager (logged), never edited.
create policy battery_readings_delete on public.battery_readings for delete to authenticated
  using (org_id = any ((select private.my_org_ids())::uuid[]) and private.has_role(org_id, array['owner', 'manager']::public.member_role[]));
