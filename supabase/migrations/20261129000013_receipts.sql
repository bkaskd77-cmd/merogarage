-- Step 4 Part B: receipts (spec: docs/specs/step4-receipts-payments.md).
-- Each delivered job gets a receipt number per garage (R-1, R-2 …), set by the database at the first
-- delivery and kept if the job is reopened and delivered again. The private link shows the receipt.
-- No job was delivered before this migration, so there is nothing to backfill.

alter table public.job_counters add column last_receipt_no integer not null default 0;
alter table public.jobs add column receipt_no integer;
create unique index jobs_org_receipt_uq on public.jobs (org_id, receipt_no) where receipt_no is not null;

-- jobs_before_write from 20261129000012 plus receipt numbers.
create or replace function private.jobs_before_write()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_role public.member_role := private.member_role_in(new.org_id);
begin
  if new.assigned_to is not null and not exists (
       select 1 from public.members m where m.org_id = new.org_id and m.user_id = new.assigned_to and m.active) then
    raise exception 'assignee_not_member' using errcode = 'P0001';
  end if;

  if tg_op = 'INSERT' then
    insert into public.job_counters (org_id, last_no) values (new.org_id, 1)
      on conflict (org_id) do update set last_no = public.job_counters.last_no + 1
      returning last_no into new.number;
    new.status := 'received';
    new.complaint := btrim(new.complaint);
    new.subtotal_paisa := 0;
    new.discount_paisa := 0;
    new.total_paisa := 0;
    new.paid_paisa := 0;
    new.balance_paisa := 0;
    new.receipt_no := null;
    new.estimate_version := 1;
    new.approved_version := null;
    new.approved_at := null;
    new.approval_method := null;
    new.delivered_at := null;
    new.cancelled_at := null;
    new.created_by := auth.uid();
    return new;
  end if;

  new.org_id := old.org_id;
  new.number := old.number;
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  new.receipt_no := old.receipt_no;

  if new.status is distinct from old.status then
    if not private.can_move_job(old.status, new.status, v_role) then
      raise exception 'status_not_allowed' using errcode = '42501';
    end if;
    if new.status = 'cancelled' and new.paid_paisa > 0 then
      raise exception 'void_payments_first' using errcode = 'P0001';
    end if;
    new.delivered_at := case when new.status = 'delivered' then now() end;
    -- first delivery gets the next receipt number of this garage; re-delivery keeps it
    if new.status = 'delivered' and old.receipt_no is null then
      update public.job_counters c set last_receipt_no = c.last_receipt_no + 1
      where c.org_id = new.org_id returning c.last_receipt_no into new.receipt_no;
    end if;
    new.cancelled_at := case when new.status = 'cancelled' then now() end;
  elsif old.status in ('delivered', 'cancelled')
        and (to_jsonb(new) - 'updated_at' - 'paid_paisa' - 'balance_paisa')
            is distinct from (to_jsonb(old) - 'updated_at' - 'paid_paisa' - 'balance_paisa') then
    raise exception 'job_closed' using errcode = 'P0001';
  else
    new.delivered_at := old.delivered_at;
    new.cancelled_at := old.cancelled_at;
  end if;

  if new.discount_paisa > new.subtotal_paisa then new.discount_paisa := new.subtotal_paisa; end if;
  new.total_paisa := new.subtotal_paisa - new.discount_paisa;
  new.balance_paisa := new.total_paisa - new.paid_paisa; -- negative = paid more than the (reduced) total
  new.estimate_version := old.estimate_version + case when new.total_paisa is distinct from old.total_paisa then 1 else 0 end;

  if new.approved_version is distinct from old.approved_version then
    if new.approved_version is null or new.approved_version <> new.estimate_version or old.status not in ('received', 'working', 'waiting_parts', 'ready') then
      raise exception 'approval_version_mismatch' using errcode = 'P0001';
    end if;
    new.approved_at := now();
    new.approval_method := case when current_setting('app.approval_method', true) = 'link' then 'link' else 'in_person' end;
  else
    new.approved_at := old.approved_at;
    new.approval_method := old.approval_method;
  end if;
  return new;
end $$;

-- get_job_by_token from 20261129000008 plus receipt fields: receipt number, paid, balance, the garage's
-- address, and non-voided payments (amount, method, date only; no notes, no staff names).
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
