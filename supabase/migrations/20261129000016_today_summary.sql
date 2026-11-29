-- Step 6 Part A: Today screen (spec: docs/specs/step6-today-offline.md).
-- One call with today's numbers for a garage (Nepal calendar day). Income totals only for owner, manager
-- and cashier. The BS month start comes from the app (the BS calendar lives in packages/core); the server
-- accepts a date 0–32 days back only, otherwise it counts the month from today.
-- Individual payments on a job stay visible to all staff, as before; only the totals are role-limited here.

create index if not exists jobs_org_created_idx on public.jobs (org_id, created_at desc);
create index if not exists jobs_org_delivered_idx on public.jobs (org_id, delivered_at) where delivered_at is not null;

create or replace function public.today_summary(p_org uuid, p_month_start date default null)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kathmandu')::date;
  v_day_start timestamptz := v_today::timestamp at time zone 'Asia/Kathmandu';
  v_month date := case when p_month_start between v_today - 32 and v_today then p_month_start else v_today end;
  v_month_start timestamptz := v_month::timestamp at time zone 'Asia/Kathmandu';
  v_money jsonb;
  v_jobs jsonb;
  v_dues jsonb;
  v_rem jsonb;
begin
  if not private.is_member(p_org) then raise exception 'forbidden' using errcode = '42501'; end if;

  if private.member_role_in(p_org) in ('owner', 'manager', 'cashier') then
    select jsonb_build_object(
             'today_paisa', coalesce(sum(p.amount_paisa) filter (where p.received_at >= v_day_start), 0),
             'cash_paisa',  coalesce(sum(p.amount_paisa) filter (where p.received_at >= v_day_start and p.method = 'cash'), 0),
             'qr_paisa',    coalesce(sum(p.amount_paisa) filter (where p.received_at >= v_day_start and p.method = 'qr'), 0),
             'bank_paisa',  coalesce(sum(p.amount_paisa) filter (where p.received_at >= v_day_start and p.method = 'bank'), 0),
             'month_paisa', coalesce(sum(p.amount_paisa), 0),
             'month_start', v_month)
      into v_money
      from public.payments p
     where p.org_id = p_org and p.voided_at is null and p.received_at >= v_month_start;
  end if;

  select jsonb_build_object(
           'new_today',       (select count(*) from public.jobs j where j.org_id = p_org and j.created_at >= v_day_start),
           'delivered_today', (select count(*) from public.jobs j where j.org_id = p_org and j.status = 'delivered' and j.delivered_at >= v_day_start),
           'received',        count(*) filter (where j.status = 'received'),
           'working',         count(*) filter (where j.status = 'working'),
           'waiting_parts',   count(*) filter (where j.status = 'waiting_parts'),
           'ready',           count(*) filter (where j.status = 'ready'))
    into v_jobs
    from public.jobs j
   where j.org_id = p_org and j.status in ('received', 'working', 'waiting_parts', 'ready');

  select jsonb_build_object('customers', d.customers, 'due_paisa', d.due_paisa) into v_dues from public.dues_total(p_org) d;

  select jsonb_build_object('due_today', public.reminders_due_count(p_org), 'sent_30d', s.sent, 'came_back_30d', s.came_back)
    into v_rem from public.reminder_stats(p_org, 30) s;

  return jsonb_build_object('today', v_today, 'money', v_money, 'jobs', v_jobs, 'dues', v_dues, 'reminders', v_rem);
end $$;

revoke execute on function public.today_summary(uuid, date) from public, anon;
grant execute on function public.today_summary(uuid, date) to authenticated;
