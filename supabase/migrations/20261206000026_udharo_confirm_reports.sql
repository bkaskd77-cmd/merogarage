-- Garage depth Part A (spec: docs/specs/garage-depth.md).
-- 1) Udharo the customer confirms on the receipt link, with a pay-by date (7, 15 or 30 days).
-- 2) Udharo ageing for the due list (0–30, 31–60, 61–90, more than 90 Nepal days since delivery).
-- 3) Garage reports for a period (owner, manager, cashier only), totals only.
-- Expand only: a new table and new functions; list_dues and get_job_by_token gain fields that older apps ignore.
-- Values here MUST match packages/core/src/udharo.ts (checked by a test).

-- ================================================================ confirmations (append-only)
create table public.balance_confirmations (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations (id) on delete cascade,
  job_id       uuid not null,
  document_id  uuid references public.documents (id), -- the receipt the customer saw
  amount_paisa bigint not null check (amount_paisa > 0),
  pay_days     smallint not null check (pay_days in (7, 15, 30)),
  pay_by       date not null, -- Nepal date
  confirmed_at timestamptz not null default now(),
  foreign key (job_id, org_id) references public.jobs (id, org_id) on delete cascade
);
create index balance_confirmations_job_idx on public.balance_confirmations (job_id, confirmed_at desc);
create index balance_confirmations_job_org_idx on public.balance_confirmations (job_id, org_id);
create index balance_confirmations_org_idx on public.balance_confirmations (org_id);
create index balance_confirmations_document_idx on public.balance_confirmations (document_id);

-- Never changed after it is written (rows go only with their job or garage).
create or replace function private.balance_confirmations_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'append_only' using errcode = 'P0001';
end $$;
create trigger balance_confirmations_no_update before update on public.balance_confirmations
  for each row execute function private.balance_confirmations_guard();

alter table public.balance_confirmations enable row level security;
revoke all on public.balance_confirmations from anon, authenticated;
grant select on public.balance_confirmations to authenticated;
create policy balance_confirmations_select on public.balance_confirmations for select to authenticated
  using (org_id = any ((select private.my_org_ids())::uuid[]));

-- The confirmation that still counts for a job: same receipt, balance at most the confirmed amount, newest first.
-- Security invoker: garage users see only their own rows (RLS); the link functions call it as definer.
create or replace function private.current_confirmation(p_job uuid, p_doc uuid, p_balance bigint)
returns setof public.balance_confirmations language sql stable security invoker set search_path = '' rows 1 as $$
  select c.* from public.balance_confirmations c
  where c.job_id = p_job and p_balance > 0 and c.document_id is not distinct from p_doc and c.amount_paisa >= p_balance
  order by c.confirmed_at desc
  limit 1;
$$;

-- ================================================================ the customer confirms (receipt link)
-- Returns confirmed / already / changed / not_due / too_many. A wrong or expired link raises invalid_link.
create or replace function public.confirm_balance(p_token text, p_amount_paisa bigint, p_days int)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_job public.jobs;
  v_link public.job_links;
  v_today date := private.nepal_today();
  v_id uuid;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{43}$' then raise exception 'invalid_link' using errcode = 'P0001'; end if;
  if p_days is null or p_days not in (7, 15, 30) then raise exception 'invalid_days' using errcode = 'P0001'; end if;
  select * into v_link from public.job_links l where l.token = p_token;
  if v_link.id is null then raise exception 'invalid_link' using errcode = 'P0001'; end if;
  select * into v_job from public.jobs j where j.id = v_link.job_id for update;
  if not coalesce(private.job_link_valid(v_job.status, v_job.delivered_at, v_link.created_at, v_link.revoked_at), false) then
    raise exception 'invalid_link' using errcode = 'P0001';
  end if;
  if v_job.status <> 'delivered' or v_job.balance_paisa <= 0 then return 'not_due'; end if;
  if p_amount_paisa is distinct from v_job.balance_paisa then return 'changed'; end if;
  if exists (select 1 from private.current_confirmation(v_job.id, v_job.receipt_doc_id, v_job.balance_paisa)) then
    return 'already';
  end if;
  if (select count(*) from public.balance_confirmations c
       where c.job_id = v_job.id and c.confirmed_at >= v_today::timestamp at time zone 'Asia/Kathmandu') >= 5 then return 'too_many'; end if;

  insert into public.balance_confirmations (org_id, job_id, document_id, amount_paisa, pay_days, pay_by)
  values (v_job.org_id, v_job.id, v_job.receipt_doc_id, v_job.balance_paisa, p_days, v_today + p_days)
  returning id into v_id;
  perform private.write_audit(v_job.org_id, 'create', 'balance_confirmations', v_id,
    jsonb_build_object('job_id', v_job.id, 'amount_paisa', v_job.balance_paisa, 'pay_by', v_today + p_days, 'via', 'link'));
  return 'confirmed';
end $$;

-- get_job_by_token from 20261129000013 plus: the receipt's number and fiscal year, the confirmation that
-- still counts (amount, pay-by date, when), and the pay-by choices. Nothing else changes.
create or replace function public.get_job_by_token(p_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_job public.jobs;
  v_link public.job_links;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{43}$' then return null; end if;
  select * into v_link from public.job_links l where l.token = p_token;
  if v_link.id is null then return null; end if;
  select * into v_job from public.jobs j where j.id = v_link.job_id;
  if not coalesce(private.job_link_valid(v_job.status, v_job.delivered_at, v_link.created_at, v_link.revoked_at), false) then return null; end if;
  return jsonb_build_object(
    'garage', (select jsonb_build_object('name', o.name, 'phone', o.phone,
                 'address', concat_ws(', ', nullif(o.address, ''), nullif(o.municipality, ''), nullif(o.district, '')))
               from public.organizations o where o.id = v_job.org_id),
    'plate', (select a.identifier_key from public.assets a where a.id = v_job.asset_id),
    'customer_first_name', (select split_part(btrim(c.name), ' ', 1) from public.customers c where c.id = v_job.customer_id),
    'job', jsonb_build_object(
      'number', v_job.number, 'status', v_job.status, 'complaint', v_job.complaint,
      'promised_at', v_job.promised_at, 'created_at', v_job.created_at, 'delivered_at', v_job.delivered_at,
      'subtotal_paisa', v_job.subtotal_paisa, 'discount_paisa', v_job.discount_paisa, 'total_paisa', v_job.total_paisa,
      'paid_paisa', v_job.paid_paisa, 'balance_paisa', v_job.balance_paisa, 'receipt_no', v_job.receipt_no,
      'estimate_version', v_job.estimate_version, 'approved_version', v_job.approved_version,
      'approved_at', v_job.approved_at, 'approval_method', v_job.approval_method, 'call_requested_at', v_job.call_requested_at),
    'receipt', (select jsonb_build_object('number', d.number, 'fiscal_year', d.fiscal_year)
                from public.documents d where d.id = v_job.receipt_doc_id and d.status = 'issued'),
    'confirmation', (select jsonb_build_object('amount_paisa', c.amount_paisa, 'pay_by', c.pay_by, 'confirmed_at', c.confirmed_at)
                     from private.current_confirmation(v_job.id, v_job.receipt_doc_id, v_job.balance_paisa) c),
    'pay_days', '[7, 15, 30]'::jsonb,
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object('kind', l.kind, 'description', l.description, 'qty', l.qty,
               'unit_price_paisa', l.unit_price_paisa, 'line_total_paisa', l.line_total_paisa) order by l.position, l.created_at)
      from public.job_lines l where l.job_id = v_job.id), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object('amount_paisa', p.amount_paisa, 'method', p.method, 'received_at', p.received_at) order by p.received_at)
      from public.payments p where p.job_id = v_job.id and p.voided_at is null), '[]'::jsonb),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object('kind', e.kind, 'status', e.status, 'at', e.at) order by e.at)
      from public.job_events e where e.job_id = v_job.id), '[]'::jsonb)
  );
end $$;

-- ================================================================ due list with confirmations and age
-- list_dues from 20261129000012 plus: how much of the customer's udharo is confirmed, how many jobs are not,
-- the earliest pay-by date and whether any pay-by date has passed. Same order and paging.
drop function public.list_dues(uuid, int, int);
create function public.list_dues(p_org uuid, p_limit int default 20, p_offset int default 0)
returns table (customer_id uuid, customer_name text, customer_phone text, due_paisa bigint, jobs_count int,
               oldest_delivered_at timestamptz, confirmed_paisa bigint, unconfirmed_jobs int, pay_by date, pay_by_passed boolean)
language sql stable security invoker set search_path = '' as $$
  select c.id, c.name, c.phone, sum(j.balance_paisa)::bigint, count(*)::int, min(j.delivered_at),
         coalesce(sum(j.balance_paisa) filter (where cf.id is not null), 0)::bigint,
         (count(*) filter (where cf.id is null))::int,
         min(cf.pay_by),
         coalesce(bool_or(cf.pay_by < (now() at time zone 'Asia/Kathmandu')::date), false)
  from public.jobs j
  join public.customers c on c.id = j.customer_id
  left join lateral private.current_confirmation(j.id, j.receipt_doc_id, j.balance_paisa) cf on true
  where j.org_id = p_org and j.status = 'delivered' and j.balance_paisa > 0
  group by c.id, c.name, c.phone
  order by min(j.delivered_at), c.id
  limit least(greatest(coalesce(p_limit, 20), 1), 50)
  offset least(greatest(coalesce(p_offset, 0), 0), 10000);
$$;

-- Udharo by age of each unpaid job (Nepal days since delivery): always four rows, oldest group last.
create or replace function public.dues_ageing(p_org uuid)
returns table (bucket text, jobs int, customers int, due_paisa bigint, confirmed_paisa bigint)
language sql stable security invoker set search_path = '' as $$
  with v as (
    select j.customer_id, j.balance_paisa, cf.id is not null as confirmed,
           (now() at time zone 'Asia/Kathmandu')::date - (j.delivered_at at time zone 'Asia/Kathmandu')::date as days
    from public.jobs j
    left join lateral private.current_confirmation(j.id, j.receipt_doc_id, j.balance_paisa) cf on true
    where j.org_id = p_org and j.status = 'delivered' and j.balance_paisa > 0
  ), b as (
    select case when v.days <= 30 then '0_30' when v.days <= 60 then '31_60' when v.days <= 90 then '61_90' else '90_plus' end as bucket,
           v.customer_id, v.balance_paisa, v.confirmed
    from v
  )
  select k.bucket, count(b.customer_id)::int, count(distinct b.customer_id)::int,
         coalesce(sum(b.balance_paisa), 0)::bigint, coalesce(sum(b.balance_paisa) filter (where b.confirmed), 0)::bigint
  from (values (1, '0_30'), (2, '31_60'), (3, '61_90'), (4, '90_plus')) k (ord, bucket)
  left join b on b.bucket = k.bucket
  group by k.ord, k.bucket
  order by k.ord;
$$;

-- ================================================================ garage report (owner, manager, cashier)
-- p_from / p_to: Nepal calendar dates (both included, at most 366 days); the app picks a BS month or fiscal year.
create or replace function public.garage_report(p_org uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  v_start timestamptz;
  v_end timestamptz; -- exclusive
  v_money jsonb;
  v_billed jsonb;
  v_new_jobs int;
  v_ageing jsonb;
  v_top jsonb;
begin
  if not private.is_member(p_org) then raise exception 'forbidden' using errcode = '42501'; end if;
  if private.member_role_in(p_org) not in ('owner', 'manager', 'cashier') then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 365 then
    raise exception 'invalid_period' using errcode = 'P0001';
  end if;
  v_start := p_from::timestamp at time zone 'Asia/Kathmandu';
  v_end := (p_to + 1)::timestamp at time zone 'Asia/Kathmandu';

  -- Money received in the period; "udharo collected" = paid for a job delivered on an earlier Nepal day.
  select jsonb_build_object(
           'total_paisa', coalesce(sum(p.amount_paisa), 0),
           'cash_paisa',  coalesce(sum(p.amount_paisa) filter (where p.method = 'cash'), 0),
           'qr_paisa',    coalesce(sum(p.amount_paisa) filter (where p.method = 'qr'), 0),
           'bank_paisa',  coalesce(sum(p.amount_paisa) filter (where p.method = 'bank'), 0),
           'udharo_collected_paisa', coalesce(sum(p.amount_paisa) filter (
             where j.delivered_at is not null
               and (j.delivered_at at time zone 'Asia/Kathmandu')::date < (p.received_at at time zone 'Asia/Kathmandu')::date), 0))
    into v_money
    from public.payments p
    join public.jobs j on j.id = p.job_id
   where p.org_id = p_org and p.voided_at is null and p.received_at >= v_start and p.received_at < v_end;

  -- Work billed on jobs delivered in the period; new udharo = unpaid at the end of the delivery day.
  select jsonb_build_object(
           'delivered_jobs', count(*),
           'total_paisa',    coalesce(sum(j.total_paisa), 0),
           'discount_paisa', coalesce(sum(j.discount_paisa), 0),
           'labour_paisa',   coalesce(sum(l.labour), 0),
           'parts_paisa',    coalesce(sum(l.parts), 0),
           'other_paisa',    coalesce(sum(l.other), 0),
           'avg_days_to_deliver', round(avg(extract(epoch from j.delivered_at - j.created_at) / 86400)::numeric, 1),
           'new_udharo_paisa', coalesce(sum(greatest(j.total_paisa - coalesce((
               select sum(p.amount_paisa) from public.payments p
                where p.job_id = j.id and p.voided_at is null
                  and p.received_at < ((j.delivered_at at time zone 'Asia/Kathmandu')::date + 1)::timestamp at time zone 'Asia/Kathmandu'), 0), 0)), 0))
    into v_billed
    from public.jobs j
    left join lateral (
      select sum(x.line_total_paisa) filter (where x.kind = 'labour') as labour,
             sum(x.line_total_paisa) filter (where x.kind = 'part') as parts,
             sum(x.line_total_paisa) filter (where x.kind = 'other') as other
      from public.job_lines x where x.job_id = j.id
    ) l on true
   where j.org_id = p_org and j.status = 'delivered' and j.delivered_at >= v_start and j.delivered_at < v_end;

  select count(*) into v_new_jobs from public.jobs j
   where j.org_id = p_org and j.status <> 'cancelled' and j.created_at >= v_start and j.created_at < v_end;

  -- Udharo today by age (not limited to the period).
  select coalesce(jsonb_agg(jsonb_build_object('bucket', a.bucket, 'jobs', a.jobs, 'customers', a.customers,
                                               'due_paisa', a.due_paisa, 'confirmed_paisa', a.confirmed_paisa)), '[]'::jsonb)
    into v_ageing from public.dues_ageing(p_org) a;

  -- Top 10 services (labour and other lines) on jobs delivered in the period, by count and by amount.
  with s as (
    select btrim(regexp_replace(x.description, '\s+', ' ', 'g')) as label, x.line_total_paisa
    from public.job_lines x
    join public.jobs j on j.id = x.job_id
    where j.org_id = p_org and j.status = 'delivered' and j.delivered_at >= v_start and j.delivered_at < v_end
      and x.kind in ('labour', 'other')
  ), g as (
    select lower(s.label) as k, mode() within group (order by s.label) as label, count(*)::int as times,
           sum(s.line_total_paisa)::bigint as amount_paisa
    from s where s.label <> '' group by lower(s.label)
  )
  select jsonb_build_object(
           'by_count', coalesce((select jsonb_agg(jsonb_build_object('label', t.label, 'times', t.times, 'amount_paisa', t.amount_paisa)
                                                  order by t.times desc, t.amount_paisa desc, t.k)
                                 from (select * from g order by g.times desc, g.amount_paisa desc, g.k limit 10) t), '[]'::jsonb),
           'by_amount', coalesce((select jsonb_agg(jsonb_build_object('label', t.label, 'times', t.times, 'amount_paisa', t.amount_paisa)
                                                   order by t.amount_paisa desc, t.times desc, t.k)
                                  from (select * from g order by g.amount_paisa desc, g.times desc, g.k limit 10) t), '[]'::jsonb))
    into v_top;

  return jsonb_build_object(
    'from', p_from, 'to', p_to,
    'money', v_money,
    'billed', v_billed,
    'jobs', jsonb_build_object('new', v_new_jobs, 'delivered', v_billed -> 'delivered_jobs',
                               'avg_days_to_deliver', v_billed -> 'avg_days_to_deliver'),
    'udharo', jsonb_build_object('new_paisa', v_billed -> 'new_udharo_paisa',
                                 'collected_paisa', v_money -> 'udharo_collected_paisa',
                                 'now', v_ageing),
    'top_services', v_top);
end $$;

-- ================================================================ grants
revoke execute on function private.balance_confirmations_guard() from public, anon, authenticated;
revoke execute on function private.current_confirmation(uuid, uuid, bigint) from public, anon;
grant execute on function private.current_confirmation(uuid, uuid, bigint) to authenticated;
revoke execute on function public.confirm_balance(text, bigint, int) from public;
grant execute on function public.confirm_balance(text, bigint, int) to anon, authenticated;
revoke execute on function public.get_job_by_token(text) from public;
grant execute on function public.get_job_by_token(text) to anon, authenticated;
revoke execute on function public.list_dues(uuid, int, int), public.dues_ageing(uuid), public.garage_report(uuid, date, date) from public, anon;
grant execute on function public.list_dues(uuid, int, int), public.dues_ageing(uuid), public.garage_report(uuid, date, date) to authenticated;
