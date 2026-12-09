-- Owner feedback 9 Dec 2026:
-- 1. The garage owner decides how long customers may take to pay udharo: up to 3 choices of 1–90 days (default
--    7, 15, 30). The customer picks one of the garage's choices on the receipt link.
-- 2. History says how a job was delivered: the delivered event keeps the total, paid and balance at that moment
--    ("Delivered · Rs 500 on udharo" / "Delivered · paid in full").

-- ================================================================ 1. the garage's udharo day choices
alter table public.organizations add column udharo_days smallint[] not null default '{7,15,30}'
  check (cardinality(udharo_days) between 1 and 3 and array_position(udharo_days, null) is null
         and 1 <= all (udharo_days) and 90 >= all (udharo_days));

alter table public.balance_confirmations drop constraint balance_confirmations_pay_days_check;
alter table public.balance_confirmations add constraint balance_confirmations_pay_days_check check (pay_days between 1 and 90);

-- Owner only (a money-control decision); stored sorted and without repeats; audited.
create or replace function public.set_udharo_days(p_org uuid, p_days int[])
returns smallint[] language plpgsql security definer set search_path = '' as $$
declare
  v_days smallint[];
begin
  if not private.has_role(p_org, array['owner']::public.member_role[]) then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_days is null or exists (select 1 from unnest(p_days) d where d is null or d < 1 or d > 90) then
    raise exception 'days_invalid' using errcode = 'P0001';
  end if;
  select array_agg(distinct d::smallint order by d::smallint) into v_days from unnest(p_days) d;
  if v_days is null or cardinality(v_days) > 3 then raise exception 'days_invalid' using errcode = 'P0001'; end if;
  update public.organizations set udharo_days = v_days where id = p_org;
  perform private.write_audit(p_org, 'update', 'organization_udharo_days', p_org, jsonb_build_object('udharo_days', v_days));
  return v_days;
end $$;
revoke execute on function public.set_udharo_days(uuid, int[]) from public, anon, authenticated;
grant execute on function public.set_udharo_days(uuid, int[]) to authenticated;

-- confirm_balance from 20261206000028: the days must be one of the garage's choices.
create or replace function public.confirm_balance(p_token text, p_amount_paisa bigint, p_days int)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_job public.jobs;
  v_link public.job_links;
  v_today date := private.nepal_today();
  v_id uuid;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{43}$' then raise exception 'invalid_link' using errcode = 'P0001'; end if;
  if p_days is null or p_days < 1 or p_days > 90 then raise exception 'invalid_days' using errcode = 'P0001'; end if;
  select * into v_link from public.job_links l where l.token = p_token;
  if v_link.id is null then raise exception 'invalid_link' using errcode = 'P0001'; end if;
  select * into v_job from public.jobs j where j.id = v_link.job_id for update;
  if not coalesce(private.job_link_open(v_job.status, v_job.delivered_at, v_link.created_at, v_link.revoked_at, v_job.balance_paisa), false) then
    raise exception 'invalid_link' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.organizations o where o.id = v_job.org_id and p_days = any (o.udharo_days)) then
    raise exception 'invalid_days' using errcode = 'P0001';
  end if;
  if v_job.status <> 'delivered' or v_job.balance_paisa <= 0 then return 'not_due'; end if;
  if p_amount_paisa is distinct from v_job.balance_paisa then return 'changed'; end if;
  if exists (select 1 from private.current_confirmation(v_job.id, v_job.receipt_doc_id, v_job.balance_paisa)) then
    return 'already';
  end if;
  if (select count(*) from public.balance_confirmations c
       where c.job_id = v_job.id and c.confirmed_at >= v_today::timestamp at time zone 'Asia/Kathmandu') >= 5 then return 'too_many'; end if;

  insert into public.balance_confirmations (org_id, job_id, document_id, amount_paisa, pay_days, pay_by, confirmed_at)
  values (v_job.org_id, v_job.id, v_job.receipt_doc_id, v_job.balance_paisa, p_days, v_today + p_days, clock_timestamp())
  returning id into v_id;
  perform private.write_audit(v_job.org_id, 'create', 'balance_confirmations', v_id,
    jsonb_build_object('job_id', v_job.id, 'amount_paisa', v_job.balance_paisa, 'pay_by', v_today + p_days, 'via', 'link'));
  return 'confirmed';
end $$;

-- get_job_by_token from 20261209000034; pay_days are now the garage's own choices.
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
  if not coalesce(private.job_link_open(v_job.status, v_job.delivered_at, v_link.created_at, v_link.revoked_at, v_job.balance_paisa), false) then return null; end if;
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
    'pay_days', (select to_jsonb(o.udharo_days) from public.organizations o where o.id = v_job.org_id),
    'parts_expected_on', case when v_job.status = 'waiting_parts' then (
      select max(r.expected_on) from public.part_requests r where r.job_id = v_job.id and r.status = 'ordered') end,
    'pay_to', case when v_job.status in ('ready', 'delivered') and v_job.balance_paisa > 0 then (
      select jsonb_strip_nulls(jsonb_build_object('esewa', d.esewa_id, 'khalti', d.khalti_id, 'bank_name', d.bank_name,
               'bank_account_name', d.bank_account_name, 'bank_account_number', d.bank_account_number, 'note', d.note))
      from public.org_pay_details d where d.org_id = v_job.org_id) end,
    'claim', (select jsonb_build_object('amount_paisa', c.amount_paisa, 'method', c.method, 'status', c.status, 'claimed_at', c.claimed_at)
              from public.payment_claims c where c.job_id = v_job.id and c.claimed_at > now() - interval '30 days'
              order by c.claimed_at desc limit 1),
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

-- ================================================================ 2. how a job was delivered
-- jobs_after_write from 20261129000007, plus the money at the moment of delivery on the delivered event.
create or replace function private.jobs_after_write()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.job_events (job_id, org_id, kind, status, detail, by)
    values (new.id, new.org_id, 'status', new.status,
            case when new.status = 'delivered' then jsonb_build_object(
              'total_paisa', new.total_paisa, 'paid_paisa', new.paid_paisa, 'balance_paisa', new.balance_paisa) end,
            auth.uid());
  end if;
  if tg_op = 'UPDATE' and new.approved_version is distinct from old.approved_version then
    insert into public.job_events (job_id, org_id, kind, detail, by)
    values (new.id, new.org_id, 'approval',
            jsonb_build_object('version', new.approved_version, 'method', new.approval_method, 'total_paisa', new.total_paisa),
            auth.uid());
  end if;
  return null;
end $$;

-- Earlier deliveries: what was paid by the moment of delivery (payments recorded later were udharo paid back).
update public.job_events e
   set detail = (
     select jsonb_build_object('total_paisa', j.total_paisa, 'paid_paisa', p.paid, 'balance_paisa', j.total_paisa - p.paid)
     from public.jobs j
     cross join lateral (
       select coalesce(sum(x.amount_paisa), 0)::bigint as paid from public.payments x
       where x.job_id = j.id and x.voided_at is null and x.received_at <= e.at) p
     where j.id = e.job_id)
 where e.kind = 'status' and e.status = 'delivered' and e.detail is null;
