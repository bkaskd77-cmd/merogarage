-- Step 5 Part A: reminders (spec: docs/specs/step5-reminders.md).
-- Free now: the garage sends from its own phone (WhatsApp/SMS with the message written); the server keeps
-- the list, the rules and the send log. Paid automatic SMS later via sending_mode (not switched on).
-- Rules MUST match packages/core/src/reminders.ts: Nepal calendar days, night lock 21:00–07:00
-- (a send is still recorded until 21:15), consent only, at most one sent per vehicle and kind every 7 days.

-- ================================================================ helpers (server only)
create or replace function private.nepal_today()
returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'Asia/Kathmandu')::date;
$$;

create or replace function private.can_log_send(p_at timestamptz)
returns boolean language sql stable set search_path = '' as $$
  select (p_at at time zone 'Asia/Kathmandu')::time >= time '07:00'
     and (p_at at time zone 'Asia/Kathmandu')::time < time '21:15';
$$;

-- ================================================================ garage settings
create table public.reminder_settings (
  org_id       uuid primary key references public.organizations (id) on delete cascade,
  -- Days until the next service reminder, by vehicle kind (generic: keys are asset kinds, not columns).
  service_days jsonb not null default '{"two_wheeler": 90, "car": 180, "other": 180}'::jsonb,
  -- 'manual' = the garage taps Send (free). 'auto_sms' = paid, later; only the server may switch it.
  sending_mode text not null default 'manual' check (sending_mode in ('manual', 'auto_sms')),
  updated_by   uuid default auth.uid() references auth.users (id) on delete set null,
  updated_at   timestamptz not null default now()
);
create index reminder_settings_updated_by_idx on public.reminder_settings (updated_by);

create or replace function private.reminder_settings_prepare()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_role(new.org_id, array['owner', 'manager']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if jsonb_typeof(new.service_days) is distinct from 'object' or exists (
       select 1 from jsonb_each(new.service_days) e
       where e.key not in ('two_wheeler', 'car', 'other')
          or case when jsonb_typeof(e.value) <> 'number' then true
                  else (e.value)::numeric <> trunc((e.value)::numeric) or (e.value)::numeric not between 15 and 730 end) then
    raise exception 'settings_invalid' using errcode = 'P0001';
  end if;
  new.service_days := '{"two_wheeler": 90, "car": 180, "other": 180}'::jsonb || new.service_days;
  new.sending_mode := case when tg_op = 'INSERT' then 'manual' else old.sending_mode end;
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end $$;
create trigger reminder_settings_prepare before insert or update on public.reminder_settings
  for each row execute function private.reminder_settings_prepare();

create or replace function private.reminder_settings_audit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.write_audit(new.org_id, case when tg_op = 'INSERT' then 'create' else 'update' end, 'reminder_settings', new.org_id,
                              jsonb_build_object('service_days', new.service_days, 'sending_mode', new.sending_mode));
  return null;
end $$;
create trigger reminder_settings_audit after insert or update on public.reminder_settings
  for each row execute function private.reminder_settings_audit();

-- The garage's interval for a vehicle kind; defaults 90 days (two-wheeler) and 180 (others).
create or replace function private.service_days_for(p_org uuid, p_kind text)
returns integer language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select (s.service_days ->> coalesce(p_kind, 'other'))::int from public.reminder_settings s where s.org_id = p_org),
    case when p_kind = 'two_wheeler' then 90 else 180 end);
$$;

-- ================================================================ reminders
create table public.reminders (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations (id) on delete cascade,
  asset_id      uuid not null,
  customer_id   uuid not null, -- the vehicle's owner when scheduled, and who was messaged when sent
  kind          text not null check (kind in ('service', 'bluebook', 'insurance', 'custom')),
  due_on        date not null, -- Nepal calendar day
  note          text check (note is null or char_length(note) between 1 and 120),
  status        text not null default 'scheduled' check (status in ('scheduled', 'sent', 'skipped')),
  snoozed_until date,
  remind_on     date not null, -- = greatest(due_on, snoozed_until), set by the server
  source_job_id uuid,          -- the delivered job that scheduled it
  sent_at       timestamptz,
  sent_by       uuid references auth.users (id) on delete set null,
  channel       text check (channel in ('whatsapp', 'sms', 'call', 'auto_sms')),
  cost_paisa    bigint not null default 0 check (cost_paisa >= 0),
  created_by    uuid default auth.uid() references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check ((status = 'sent') = (sent_at is not null and channel is not null)),
  foreign key (asset_id, org_id) references public.assets (id, org_id),
  foreign key (customer_id, org_id) references public.customers (id, org_id),
  foreign key (source_job_id, org_id) references public.jobs (id, org_id)
);
-- One upcoming reminder per vehicle and kind (custom notes can stack).
create unique index reminders_one_scheduled_uq on public.reminders (asset_id, kind) where status = 'scheduled' and kind <> 'custom';
create index reminders_list_idx on public.reminders (org_id, remind_on) where status = 'scheduled';
create index reminders_recent_sent_idx on public.reminders (asset_id, kind, sent_at desc) where status = 'sent';
create index reminders_org_sent_idx on public.reminders (org_id, sent_at desc) where status = 'sent';
create index reminders_asset_org_idx on public.reminders (asset_id, org_id);
create index reminders_customer_org_idx on public.reminders (customer_id, org_id);
create index reminders_source_job_idx on public.reminders (source_job_id, org_id);
create index reminders_sent_by_idx on public.reminders (sent_by);
create index reminders_created_by_idx on public.reminders (created_by);

-- Every field the app can't choose is set here. INSERT = schedule (replaces the upcoming one of the same kind).
-- UPDATE = one action on a scheduled reminder: sent (with channel), skipped, or snoozed (3 days from today).
create or replace function private.reminders_prepare()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_today date := private.nepal_today();
  v_customer uuid;
  v_channel text;
  v_snooze boolean;
begin
  if tg_op = 'INSERT' then
    select a.customer_id into v_customer from public.assets a where a.id = new.asset_id and a.org_id = new.org_id;
    if v_customer is null then raise exception 'not_found' using errcode = 'P0002'; end if;
    if new.due_on is null or new.due_on < v_today - 30 or new.due_on > v_today + 1100 then
      raise exception 'due_invalid' using errcode = 'P0001';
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
create trigger reminders_prepare before insert or update on public.reminders
  for each row execute function private.reminders_prepare();
create trigger reminders_audit after insert or update or delete on public.reminders
  for each row execute function private.audit_row();

-- Delivering a job schedules the next service reminder (Nepal delivery date + the garage's interval).
create or replace function private.jobs_schedule_service()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_kind text;
begin
  select a.attributes ->> 'kind' into v_kind from public.assets a where a.id = new.asset_id;
  insert into public.reminders (org_id, asset_id, kind, due_on, source_job_id)
  values (new.org_id, new.asset_id, 'service',
          (new.delivered_at at time zone 'Asia/Kathmandu')::date + private.service_days_for(new.org_id, v_kind), new.id);
  return null;
end $$;
create trigger jobs_schedule_service after update of status on public.jobs
  for each row when (new.status = 'delivered' and old.status is distinct from 'delivered')
  execute function private.jobs_schedule_service();

revoke execute on function private.nepal_today(), private.can_log_send(timestamptz), private.reminder_settings_prepare(),
  private.reminder_settings_audit(), private.service_days_for(uuid, text), private.reminders_prepare(),
  private.jobs_schedule_service() from public, anon, authenticated;

-- ================================================================ row-level security and column grants
alter table public.reminder_settings enable row level security;
alter table public.reminders enable row level security;
revoke all on public.reminder_settings, public.reminders from anon, authenticated;
grant select on public.reminder_settings, public.reminders to authenticated;
grant insert (org_id, service_days) on public.reminder_settings to authenticated;
grant update (service_days) on public.reminder_settings to authenticated;
grant insert (org_id, asset_id, kind, due_on, note) on public.reminders to authenticated;
grant update (status, channel, snoozed_until) on public.reminders to authenticated;

create policy reminder_settings_select on public.reminder_settings for select to authenticated
  using (org_id = any ((select private.my_org_ids())::uuid[]));
create policy reminder_settings_insert on public.reminder_settings for insert to authenticated
  with check (org_id = any ((select private.my_org_ids())::uuid[]));
create policy reminder_settings_update on public.reminder_settings for update to authenticated
  using (org_id = any ((select private.my_org_ids())::uuid[])) with check (org_id = any ((select private.my_org_ids())::uuid[]));
create policy reminders_select on public.reminders for select to authenticated
  using (org_id = any ((select private.my_org_ids())::uuid[]));
create policy reminders_insert on public.reminders for insert to authenticated
  with check (org_id = any ((select private.my_org_ids())::uuid[]));
create policy reminders_update on public.reminders for update to authenticated
  using (org_id = any ((select private.my_org_ids())::uuid[])) with check (org_id = any ((select private.my_org_ids())::uuid[]));

-- ================================================================ app functions (security invoker: RLS applies)
-- Today's list: overdue (up to 30 days), today, next 7 days. Only customers with reminder consent,
-- no vehicle that is in the workshop now, nothing sent for the same vehicle and kind in the last 7 days.
create or replace function public.list_reminders(p_org uuid, p_limit int default 50, p_offset int default 0)
returns table (id uuid, kind text, due_on date, remind_on date, note text, asset_id uuid, identifier_key text,
               customer_id uuid, customer_name text, customer_phone text)
language sql stable security invoker set search_path = '' as $$
  select r.id, r.kind, r.due_on, r.remind_on, r.note, a.id, a.identifier_key, c.id, c.name, c.phone
  from public.reminders r
  join public.assets a on a.id = r.asset_id and a.archived_at is null
  join public.customers c on c.id = a.customer_id and c.archived_at is null
  where r.org_id = p_org and r.status = 'scheduled'
    and r.remind_on between (now() at time zone 'Asia/Kathmandu')::date - 30 and (now() at time zone 'Asia/Kathmandu')::date + 7
    and exists (select 1 from public.consents x where x.customer_id = c.id and x.scope = 'reminders' and x.revoked_at is null)
    and not exists (select 1 from public.jobs j
                    where j.asset_id = a.id and j.org_id = p_org and j.status in ('received', 'working', 'waiting_parts', 'ready'))
    and not exists (select 1 from public.reminders s
                    where s.asset_id = r.asset_id and s.kind = r.kind and s.status = 'sent' and s.sent_at > now() - interval '7 days')
  order by r.remind_on, r.id
  limit least(greatest(coalesce(p_limit, 50), 1), 100)
  offset least(greatest(coalesce(p_offset, 0), 0), 10000);
$$;

-- For the Jobs tab banner: overdue + today (same rules as the list; counts up to 100).
create or replace function public.reminders_due_count(p_org uuid)
returns integer language sql stable security invoker set search_path = '' as $$
  select count(*)::int from public.list_reminders(p_org, 100, 0) l
  where l.remind_on <= (now() at time zone 'Asia/Kathmandu')::date;
$$;

-- p_action: 'sent' (p_channel whatsapp/sms/call), 'snooze' (3 days), 'skip'. The trigger enforces every rule.
create or replace function public.mark_reminder(p_reminder uuid, p_action text, p_channel text default null)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if p_action = 'sent' then
    update public.reminders set status = 'sent', channel = p_channel where id = p_reminder;
  elsif p_action = 'snooze' then
    update public.reminders set snoozed_until = coalesce(snoozed_until, due_on) + 1 where id = p_reminder;
  elsif p_action = 'skip' then
    update public.reminders set status = 'skipped' where id = p_reminder;
  else
    raise exception 'action_invalid' using errcode = 'P0001';
  end if;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
end $$;

-- Set the next service reminder to N days from today, or remove it (p_days null).
create or replace function public.set_service_reminder(p_asset uuid, p_days int)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  v_org uuid;
begin
  select a.org_id into v_org from public.assets a where a.id = p_asset;
  if v_org is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if p_days is null then
    update public.reminders set status = 'skipped' where asset_id = p_asset and kind = 'service' and status = 'scheduled';
  elsif p_days < 1 or p_days > 730 then
    raise exception 'due_invalid' using errcode = 'P0001';
  else
    insert into public.reminders (org_id, asset_id, kind, due_on)
    values (v_org, p_asset, 'service', (now() at time zone 'Asia/Kathmandu')::date + p_days);
  end if;
end $$;

-- Owner/manager: service intervals by vehicle kind.
create or replace function public.set_reminder_settings(p_org uuid, p_service_days jsonb)
returns void language sql security invoker set search_path = '' as $$
  insert into public.reminder_settings (org_id, service_days) values (p_org, p_service_days)
  on conflict (org_id) do update set service_days = excluded.service_days;
$$;

-- Reminders sent in the last N days, and how many of those vehicles came back within 60 days.
create or replace function public.reminder_stats(p_org uuid, p_days int default 30)
returns table (sent int, came_back int)
language sql stable security invoker set search_path = '' as $$
  select count(*)::int,
         (count(*) filter (where exists (
            select 1 from public.jobs j
            where j.asset_id = r.asset_id and j.org_id = r.org_id
              and j.created_at > r.sent_at and j.created_at <= r.sent_at + interval '60 days')))::int
  from public.reminders r
  where r.org_id = p_org and r.status = 'sent'
    and r.sent_at > now() - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 365));
$$;

revoke execute on function public.list_reminders(uuid, int, int), public.reminders_due_count(uuid),
  public.mark_reminder(uuid, text, text), public.set_service_reminder(uuid, int),
  public.set_reminder_settings(uuid, jsonb), public.reminder_stats(uuid, int) from public, anon;
grant execute on function public.list_reminders(uuid, int, int), public.reminders_due_count(uuid),
  public.mark_reminder(uuid, text, text), public.set_service_reminder(uuid, int),
  public.set_reminder_settings(uuid, jsonb), public.reminder_stats(uuid, int) to authenticated;
