-- Pay before pickup (owner decision 9 Dec 2026, spec: docs/specs/pay-before-pickup.md).
-- 1. The garage owner saves the garage's OWN eSewa / Khalti / bank details. The customer link page shows them
--    while the job is ready or delivered with money still open, so the customer can pay the garage directly.
-- 2. The customer taps "I have paid" on the link page: a claim, never a payment. It changes no balance.
-- 3. Someone who may record payments checks their eSewa/Khalti/bank and answers: received (records the payment)
--    or not received. Only then does the balance change.
-- MeroGarage never receives, holds or moves the money (rule 8). The link page only shows what the garage saved.

-- ================================================================ 1. the garage's pay details
create table public.org_pay_details (
  org_id              uuid primary key references public.organizations (id) on delete cascade,
  esewa_id            text check (esewa_id is null or char_length(esewa_id) between 3 and 60),
  khalti_id           text check (khalti_id is null or char_length(khalti_id) between 3 and 60),
  bank_name           text check (bank_name is null or char_length(bank_name) between 2 and 80),
  bank_account_name   text check (bank_account_name is null or char_length(bank_account_name) between 2 and 80),
  bank_account_number text check (bank_account_number is null or bank_account_number ~ '^[0-9A-Za-z -]{4,30}$'),
  note                text check (note is null or char_length(note) <= 200),
  updated_at          timestamptz not null default now(),
  updated_by          uuid references auth.users (id) on delete set null,
  check ((bank_name is null) = (bank_account_number is null))
);
create index org_pay_details_updated_by_idx on public.org_pay_details (updated_by);
alter table public.org_pay_details enable row level security;
revoke all on public.org_pay_details from anon, authenticated;
grant select on public.org_pay_details to authenticated;
create policy org_pay_details_select on public.org_pay_details for select to authenticated
  using (org_id = any ((select private.my_org_ids())::uuid[]));

-- Owner only. Empty values clear a field; all empty removes the details (the link page then shows none).
create or replace function public.set_pay_details(
  p_org uuid, p_esewa text, p_khalti text, p_bank_name text, p_bank_account_name text, p_bank_account_number text, p_note text
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_esewa text := nullif(btrim(p_esewa), '');
  v_khalti text := nullif(btrim(p_khalti), '');
  v_bank text := nullif(btrim(p_bank_name), '');
  v_holder text := nullif(btrim(p_bank_account_name), '');
  v_number text := nullif(regexp_replace(btrim(p_bank_account_number), '\s+', ' ', 'g'), '');
  v_note text := nullif(btrim(p_note), '');
begin
  if not private.has_role(p_org, array['owner']::public.member_role[]) then raise exception 'forbidden' using errcode = '42501'; end if;
  if (v_bank is null) <> (v_number is null) or (v_holder is not null and v_number is null) then
    raise exception 'pay_details_invalid' using errcode = 'P0001';
  end if;
  if coalesce(v_esewa, v_khalti, v_number) is null then
    delete from public.org_pay_details where org_id = p_org;
  else
    insert into public.org_pay_details as d (org_id, esewa_id, khalti_id, bank_name, bank_account_name, bank_account_number, note, updated_at, updated_by)
    values (p_org, v_esewa, v_khalti, v_bank, v_holder, v_number, v_note, now(), auth.uid())
    on conflict (org_id) do update set esewa_id = excluded.esewa_id, khalti_id = excluded.khalti_id, bank_name = excluded.bank_name,
      bank_account_name = excluded.bank_account_name, bank_account_number = excluded.bank_account_number, note = excluded.note,
      updated_at = excluded.updated_at, updated_by = excluded.updated_by;
  end if;
  -- Which details are set, never the numbers themselves.
  perform private.write_audit(p_org, 'update', 'org_pay_details', p_org,
    jsonb_build_object('esewa', v_esewa is not null, 'khalti', v_khalti is not null, 'bank', v_number is not null));
exception when check_violation then
  raise exception 'pay_details_invalid' using errcode = 'P0001';
end $$;

-- ================================================================ 2. "I have paid" claims
create table public.payment_claims (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations (id) on delete cascade,
  job_id       uuid not null,
  amount_paisa bigint not null check (amount_paisa > 0 and amount_paisa <= 100000000000),
  method       text not null check (method in ('esewa', 'khalti', 'bank')),
  status       text not null default 'pending' check (status in ('pending', 'received', 'not_received')),
  claimed_at   timestamptz not null default now(),
  resolved_at  timestamptz,
  resolved_by  uuid references auth.users (id) on delete set null,
  payment_id   uuid references public.payments (id) on delete set null,
  foreign key (job_id, org_id) references public.jobs (id, org_id) on delete cascade
);
create unique index payment_claims_one_pending_uq on public.payment_claims (job_id) where status = 'pending';
create index payment_claims_job_org_idx on public.payment_claims (job_id, org_id, claimed_at desc);
create index payment_claims_pending_idx on public.payment_claims (org_id, claimed_at) where status = 'pending';
create index payment_claims_resolved_by_idx on public.payment_claims (resolved_by);
create index payment_claims_payment_idx on public.payment_claims (payment_id);
alter table public.payment_claims enable row level security;
revoke all on public.payment_claims from anon, authenticated;
grant select on public.payment_claims to authenticated;
create policy payment_claims_select on public.payment_claims for select to authenticated
  using (org_id = any ((select private.my_org_ids())::uuid[]));

-- The customer, from the link page (public key, no login). Answers: claimed, already, amount, too_many, not_due.
create or replace function public.claim_payment(p_token text, p_amount_paisa bigint, p_method text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_job public.jobs;
  v_link public.job_links;
  v_pay public.org_pay_details;
  v_today date := private.nepal_today();
  v_id uuid;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{43}$' then raise exception 'invalid_link' using errcode = 'P0001'; end if;
  if p_method is null or p_method not in ('esewa', 'khalti', 'bank') then raise exception 'invalid_method' using errcode = 'P0001'; end if;
  select * into v_link from public.job_links l where l.token = p_token;
  if v_link.id is null then raise exception 'invalid_link' using errcode = 'P0001'; end if;
  select * into v_job from public.jobs j where j.id = v_link.job_id for update;
  if not coalesce(private.job_link_open(v_job.status, v_job.delivered_at, v_link.created_at, v_link.revoked_at, v_job.balance_paisa), false) then
    raise exception 'invalid_link' using errcode = 'P0001';
  end if;
  select * into v_pay from public.org_pay_details d where d.org_id = v_job.org_id;
  if v_job.status not in ('ready', 'delivered') or v_job.balance_paisa <= 0 or v_pay.org_id is null
     or (p_method = 'esewa' and v_pay.esewa_id is null) or (p_method = 'khalti' and v_pay.khalti_id is null)
     or (p_method = 'bank' and v_pay.bank_account_number is null) then
    return 'not_due';
  end if;
  if p_amount_paisa is null or p_amount_paisa <= 0 or p_amount_paisa > v_job.balance_paisa then return 'amount'; end if;
  if exists (select 1 from public.payment_claims c where c.job_id = v_job.id and c.status = 'pending') then return 'already'; end if;
  if (select count(*) from public.payment_claims c
       where c.job_id = v_job.id and c.claimed_at >= v_today::timestamp at time zone 'Asia/Kathmandu') >= 5 then return 'too_many'; end if;

  insert into public.payment_claims (org_id, job_id, amount_paisa, method, claimed_at)
  values (v_job.org_id, v_job.id, p_amount_paisa, p_method, clock_timestamp())
  returning id into v_id;
  perform private.write_audit(v_job.org_id, 'create', 'payment_claims', v_id,
    jsonb_build_object('job_id', v_job.id, 'amount_paisa', p_amount_paisa, 'method', p_method, 'via', 'link'));
  return 'claimed';
end $$;

-- The garage answers a claim. Received: records the payment (amount and method as checked by the garage; the
-- payments trigger still checks who may record and the balance). With no amount: received earlier, already recorded.
create or replace function public.resolve_payment_claim(
  p_claim uuid, p_received boolean, p_amount_paisa bigint default null, p_method text default null, p_note text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_claim public.payment_claims;
  v_payment uuid;
begin
  select * into v_claim from public.payment_claims c
  where c.id = p_claim and c.org_id = any (private.my_org_ids()::uuid[]) for update;
  if v_claim.id is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if not private.can_record_payment(v_claim.org_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if v_claim.status <> 'pending' then raise exception 'claim_resolved' using errcode = 'P0001'; end if;
  if p_received is null then raise exception 'claim_answer_required' using errcode = 'P0001'; end if;
  if p_received and p_amount_paisa is not null then
    insert into public.payments (org_id, job_id, amount_paisa, method, note)
    values (v_claim.org_id, v_claim.job_id, p_amount_paisa, p_method, p_note)
    returning id into v_payment;
  end if;
  update public.payment_claims
     set status = case when p_received then 'received' else 'not_received' end,
         resolved_at = now(), resolved_by = auth.uid(), payment_id = v_payment
   where id = v_claim.id;
  perform private.write_audit(v_claim.org_id, 'update', 'payment_claims', v_claim.id,
    jsonb_build_object('received', p_received, 'payment_id', v_payment));
  return v_payment;
end $$;

-- Pending claims of a garage, oldest first (Today and the job page). At most 50.
create or replace function public.list_payment_claims(p_org uuid)
returns table (id uuid, job_id uuid, job_number int, plate text, customer_name text, amount_paisa bigint, method text,
               claimed_at timestamptz, balance_paisa bigint, job_status public.job_status)
language sql stable security invoker set search_path = '' as $$
  select c.id, c.job_id, j.number, a.identifier_key, cu.name, c.amount_paisa, c.method, c.claimed_at, j.balance_paisa, j.status
  from public.payment_claims c
  join public.jobs j on j.id = c.job_id
  join public.assets a on a.id = j.asset_id
  join public.customers cu on cu.id = j.customer_id
  where c.org_id = p_org and c.status = 'pending' and j.status <> 'cancelled'
  order by c.claimed_at, c.id
  limit 50;
$$;

revoke execute on function public.set_pay_details(uuid, text, text, text, text, text, text),
  public.resolve_payment_claim(uuid, boolean, bigint, text, text), public.list_payment_claims(uuid),
  public.claim_payment(text, bigint, text) from public, anon, authenticated;
grant execute on function public.set_pay_details(uuid, text, text, text, text, text, text),
  public.resolve_payment_claim(uuid, boolean, bigint, text, text), public.list_payment_claims(uuid) to authenticated;
grant execute on function public.claim_payment(text, bigint, text) to anon, authenticated;

-- ================================================================ 3. link page data
-- get_job_by_token from 20261207000029, plus pay_to (the garage's own details, only while ready/delivered with a
-- balance) and claim (the customer's latest "I have paid" from the last 30 days).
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
