-- Step 5 Part B: bluebook, insurance and custom reminders (spec: docs/specs/step5-reminders.md).
-- Vehicle dates live in assets.attributes (rule 10): bluebook_expiry, insurance_expiry ("YYYY-MM-DD").
-- The reminder is due 7 days before the date; the server keeps it in step with the vehicle.
-- Rules MUST match packages/core/src/reminders.ts (vehicleDateOk, remindFromExpiry, MAX_CUSTOM_PER_VEHICLE).

-- A text → date that returns null instead of failing (for checking app input).
create or replace function private.try_date(p text)
returns date language plpgsql stable set search_path = '' as $$
begin
  if p is null or p !~ '^\d{4}-\d{2}-\d{2}$' then return null; end if;
  return p::date;
exception when others then
  return null;
end $$;

-- assets_prepare from 20261129000004 with the two reminder dates.
-- Older app versions send only kind/fuel/make/model when editing a vehicle, so a missing date key keeps
-- the stored date; a JSON null removes it.
create or replace function private.assets_prepare()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  a jsonb;
  k text;
begin
  if tg_op = 'UPDATE' and new.archived_at is distinct from old.archived_at
     and not private.has_role(old.org_id, array['owner', 'manager']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  new.identifier_raw := btrim(new.identifier_raw);
  if new.asset_type = 'vehicle' then
    foreach k in array array['bluebook_expiry', 'insurance_expiry'] loop
      if tg_op = 'UPDATE' and not (new.attributes ? k) and (old.attributes ? k) then
        new.attributes := new.attributes || jsonb_build_object(k, old.attributes -> k);
      end if;
      if new.attributes -> k = 'null'::jsonb then new.attributes := new.attributes - k; end if;
    end loop;
    a := new.attributes;
    new.identifier_key := private.plate_key(new.identifier_raw);
    if new.identifier_key is null then
      raise exception 'plate_invalid' using errcode = 'P0001';
    end if;
    if exists (select 1 from jsonb_object_keys(a) as x(key)
               where x.key not in ('kind', 'fuel', 'make', 'model', 'bluebook_expiry', 'insurance_expiry'))
       or coalesce(a ->> 'kind', '') not in ('two_wheeler', 'car', 'other')
       or coalesce(a ->> 'fuel', '') not in ('petrol', 'electric', 'diesel')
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
    if tg_op = 'INSERT' or new.identifier_key is distinct from old.identifier_key then
      insert into public.global_vehicles (plate_key) values (new.identifier_key)
        on conflict (plate_key) do nothing;
      select g.id into new.global_vehicle_id from public.global_vehicles g where g.plate_key = new.identifier_key;
    end if;
  end if;
  return new;
end $$;

-- A vehicle date set or changed → (re)schedule its reminder; removed or long past → drop the upcoming one.
create or replace function private.assets_schedule_dates()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  k text;
  v_kind text;
  v_exp date;
begin
  foreach k in array array['bluebook_expiry', 'insurance_expiry'] loop
    if (tg_op = 'INSERT' and new.attributes ? k)
       or (tg_op = 'UPDATE' and (new.attributes -> k) is distinct from (old.attributes -> k)) then
      v_kind := split_part(k, '_', 1);
      v_exp := (new.attributes ->> k)::date;
      if v_exp is not null and v_exp - 7 >= private.nepal_today() - 30 then
        insert into public.reminders (org_id, asset_id, kind, due_on) values (new.org_id, new.id, v_kind, v_exp - 7);
      else
        update public.reminders set status = 'skipped' where asset_id = new.id and kind = v_kind and status = 'scheduled';
      end if;
    end if;
  end loop;
  return null;
end $$;
create trigger assets_schedule_dates after insert or update of attributes on public.assets
  for each row execute function private.assets_schedule_dates();

-- reminders_prepare from 20261129000014 with: bluebook/insurance dates always follow the vehicle's date,
-- and at most 10 upcoming custom reminders per vehicle.
create or replace function private.reminders_prepare()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_today date := private.nepal_today();
  v_customer uuid;
  v_attrs jsonb;
  v_channel text;
  v_snooze boolean;
begin
  if tg_op = 'INSERT' then
    select a.customer_id, a.attributes into v_customer, v_attrs from public.assets a where a.id = new.asset_id and a.org_id = new.org_id;
    if v_customer is null then raise exception 'not_found' using errcode = 'P0002'; end if;
    if new.kind in ('bluebook', 'insurance') then
      new.due_on := private.try_date(v_attrs ->> (new.kind || '_expiry')) - 7;
    end if;
    if new.due_on is null or new.due_on < v_today - 30 or new.due_on > v_today + 1100 then
      raise exception 'due_invalid' using errcode = 'P0001';
    end if;
    if new.kind = 'custom' and (select count(*) from public.reminders r
                                where r.asset_id = new.asset_id and r.kind = 'custom' and r.status = 'scheduled') >= 10 then
      raise exception 'too_many_reminders' using errcode = 'P0001';
    end if;
    new.customer_id := v_customer;
    new.note := nullif(btrim(new.note), '');
    new.status := 'scheduled';
    new.snoozed_until := null;
    new.remind_on := new.due_on;
    new.sent_at := null;
    new.sent_by := null;
    new.channel := null;
    new.cost_paisa := 0;
    new.created_by := auth.uid();
    new.created_at := now();
    new.updated_at := now();
    if new.kind <> 'custom' then
      delete from public.reminders r where r.asset_id = new.asset_id and r.kind = new.kind and r.status = 'scheduled';
    end if;
    return new;
  end if;

  if old.status <> 'scheduled' then raise exception 'reminder_closed' using errcode = 'P0001'; end if;
  if new.status = 'sent' then
    v_channel := new.channel;
    if v_channel is null or v_channel not in ('whatsapp', 'sms', 'call') then
      raise exception 'channel_invalid' using errcode = 'P0001';
    end if;
    select a.customer_id into v_customer from public.assets a where a.id = old.asset_id;
    if not exists (select 1 from public.consents c
                   where c.customer_id = v_customer and c.scope = 'reminders' and c.revoked_at is null) then
      raise exception 'no_consent' using errcode = 'P0001';
    end if;
    if not private.can_log_send(now()) then raise exception 'quiet_hours' using errcode = 'P0001'; end if;
    if exists (select 1 from public.reminders r
               where r.asset_id = old.asset_id and r.kind = old.kind and r.status = 'sent' and r.sent_at > now() - interval '7 days') then
      raise exception 'too_soon' using errcode = 'P0001';
    end if;
    new := old;
    new.status := 'sent';
    new.channel := v_channel;
    new.customer_id := v_customer;
    new.sent_at := now();
    new.sent_by := auth.uid();
    new.cost_paisa := 0; -- free: sent from the garage's own phone
  elsif new.status = 'skipped' then
    new := old;
    new.status := 'skipped';
  elsif new.status = 'scheduled' then
    v_snooze := new.snoozed_until is distinct from old.snoozed_until;
    new := old;
    if v_snooze then new.snoozed_until := v_today + 3; end if;
  else
    raise exception 'status_invalid' using errcode = 'P0001';
  end if;
  new.remind_on := greatest(new.due_on, new.snoozed_until);
  new.updated_at := now();
  return new;
end $$;

revoke execute on function private.try_date(text), private.assets_schedule_dates() from public, anon, authenticated;

-- Set or remove (p_date null) a vehicle's bluebook or insurance date. Security invoker: RLS applies.
create or replace function public.set_vehicle_date(p_asset uuid, p_kind text, p_date date)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if p_kind is null or p_kind not in ('bluebook', 'insurance') then
    raise exception 'due_invalid' using errcode = 'P0001';
  end if;
  update public.assets
  set attributes = attributes || jsonb_build_object(p_kind || '_expiry', to_char(p_date, 'YYYY-MM-DD'))
  where id = p_asset;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
end $$;
revoke execute on function public.set_vehicle_date(uuid, text, date) from public, anon;
grant execute on function public.set_vehicle_date(uuid, text, date) to authenticated;
