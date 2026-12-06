-- Garage depth Part B (owner decision 6 Dec 2026): a receipt link stays open while the job still has udharo,
-- up to 180 days after delivery, so the customer can see and confirm older udharo. Other links are unchanged:
-- 30 days after delivery, never longer than 180 days after the link was made, never after stop or cancel.
-- Only the receipt page and the confirm button use the new rule; estimate answers keep the old one.

create or replace function private.job_link_open(
  p_status public.job_status, p_delivered_at timestamptz, p_link_created_at timestamptz, p_revoked_at timestamptz,
  p_balance_paisa bigint
) returns boolean language sql stable set search_path = '' as $$
  select p_revoked_at is null
     and p_status <> 'cancelled'
     and p_link_created_at > now() - interval '180 days'
     and (p_delivered_at is null
          or p_delivered_at > now() - interval '30 days'
          or (p_status = 'delivered' and p_balance_paisa > 0 and p_delivered_at > now() - interval '180 days'));
$$;
revoke execute on function private.job_link_open(public.job_status, timestamptz, timestamptz, timestamptz, bigint) from public, anon, authenticated;

-- get_job_by_token from 20261206000026, with the new link rule.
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

-- confirm_balance from 20261206000027, with the new link rule.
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
  if not coalesce(private.job_link_open(v_job.status, v_job.delivered_at, v_link.created_at, v_link.revoked_at, v_job.balance_paisa), false) then
    raise exception 'invalid_link' using errcode = 'P0001';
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
