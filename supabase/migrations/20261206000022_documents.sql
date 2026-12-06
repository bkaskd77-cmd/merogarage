-- Foundations Part 3A: locked documents (spec: docs/specs/foundations.md, Part 3; owner decisions 6 Dec 2026).
-- An issued estimate or receipt is a frozen copy with a number per business, kind and Nepali fiscal year
-- (from 1 Shrawan). It is never edited or deleted; a mistake is cancelled with a reason, and the number is never
-- reused (no gaps). Built to IRD's billing rules so we can apply for approval later; the wording stays
-- "Estimate" / "Receipt", never "Tax Invoice" (rule 5).
-- - Receipts: issued by the database at delivery. Delivered again unchanged → same receipt; changed → the old one
--   is cancelled ("replaced") and the next number is issued. A cancelled job cancels its receipt.
-- - Estimates: issued when the garage shares or prints one; an unchanged estimate keeps its number.
-- - Each document has a long random check code for the QR check page (garage, type, number, date, status, total;
--   never customer data).
-- Today's receipt numbers move in unchanged. Expand only: jobs.receipt_no stays for older app versions.
-- Rules MUST match packages/core/src/documents.ts.

-- ================================================================ Nepali fiscal years
-- 1 Shrawan of each BS year (2083 = FY 2083/84). Same values as fiscalYearStart() in packages/core (a test checks).
create table private.fiscal_years (fy int primary key, starts_on date not null unique);
insert into private.fiscal_years (fy, starts_on) values
  (2075, date '2018-07-17'),
  (2076, date '2019-07-17'),
  (2077, date '2020-07-16'),
  (2078, date '2021-07-16'),
  (2079, date '2022-07-17'),
  (2080, date '2023-07-17'),
  (2081, date '2024-07-16'),
  (2082, date '2025-07-17'),
  (2083, date '2026-07-17'),
  (2084, date '2027-07-17'),
  (2085, date '2028-07-16'),
  (2086, date '2029-07-16'),
  (2087, date '2030-07-17'),
  (2088, date '2031-07-17'),
  (2089, date '2032-07-16'),
  (2090, date '2033-07-16');

-- The fiscal year of a moment, by the Nepal date. Null outside the calendar we have (extend before Shrawan 2091).
create or replace function private.fiscal_year(p_at timestamptz)
returns int language sql stable set search_path = '' as $$
  select f.fy from private.fiscal_years f
  where f.starts_on <= (p_at at time zone 'Asia/Kathmandu')::date
    and (p_at at time zone 'Asia/Kathmandu')::date < (select max(x.starts_on) from private.fiscal_years x) + 365
  order by f.starts_on desc limit 1;
$$;
revoke execute on function private.fiscal_year(timestamptz) from public, anon, authenticated;

-- ================================================================ documents
create table public.documents (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations (id) on delete cascade,
  kind          text not null check (kind in ('estimate', 'receipt')),
  fiscal_year   int not null check (fiscal_year between 2075 and 2200),
  number        int not null check (number > 0),
  job_id        uuid,
  snapshot      jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  content_hash  text not null,
  total_paisa   bigint not null check (total_paisa >= 0),
  issued_at     timestamptz not null default now(),
  issued_by     uuid references auth.users (id) on delete set null,
  status        text not null default 'issued' check (status in ('issued', 'cancelled')),
  cancelled_at  timestamptz,
  cancelled_by  uuid references auth.users (id) on delete set null,
  cancel_reason text check (char_length(cancel_reason) between 3 and 200),
  replaced_by   uuid references public.documents (id),
  check_token   text not null unique check (check_token ~ '^[A-Za-z0-9_-]{43}$'),
  unique (org_id, kind, fiscal_year, number),
  unique (id, org_id),
  check ((status = 'cancelled') = (cancelled_at is not null and cancel_reason is not null)),
  foreign key (job_id, org_id) references public.jobs (id, org_id)
);
create index documents_job_idx on public.documents (job_id, kind, issued_at desc);
create index documents_org_issued_idx on public.documents (org_id, issued_at desc);
create index documents_issued_by_idx on public.documents (issued_by);
create index documents_cancelled_by_idx on public.documents (cancelled_by);
create index documents_replaced_by_idx on public.documents (replaced_by);

-- Numbers per business, kind and fiscal year. Written only by private.issue_document (in the same transaction
-- as the document, so a failed issue leaves no gap).
create table public.document_counters (
  org_id      uuid not null references public.organizations (id) on delete cascade,
  kind        text not null,
  fiscal_year int not null,
  last_no     int not null default 0,
  primary key (org_id, kind, fiscal_year)
);

-- Locked: on insert a fresh check code; afterwards only "issued → cancelled" (with reason) and "replaced by"
-- (once). Never deleted, except when the whole business is deleted.
create or replace function private.documents_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.check_token := private.new_link_token();
    new.status := 'issued';
    new.cancelled_at := null;
    new.cancelled_by := null;
    new.cancel_reason := null;
    new.replaced_by := null;
    return new;
  end if;
  if tg_op = 'DELETE' then
    if exists (select 1 from public.organizations o where o.id = old.org_id) then
      raise exception 'document_locked' using errcode = 'P0001';
    end if;
    return old;
  end if;
  if (to_jsonb(new) - 'status' - 'cancelled_at' - 'cancelled_by' - 'cancel_reason' - 'replaced_by')
     is distinct from (to_jsonb(old) - 'status' - 'cancelled_at' - 'cancelled_by' - 'cancel_reason' - 'replaced_by')
     or (old.replaced_by is not null and new.replaced_by is distinct from old.replaced_by)
     or (old.status = 'cancelled' and (new.status, new.cancelled_at, new.cancelled_by, new.cancel_reason)
                                      is distinct from (old.status, old.cancelled_at, old.cancelled_by, old.cancel_reason)) then
    raise exception 'document_locked' using errcode = 'P0001';
  end if;
  if new.status = 'cancelled' and old.status = 'issued' then
    new.cancel_reason := btrim(new.cancel_reason);
    new.cancelled_at := now();
    new.cancelled_by := auth.uid();
  end if;
  return new;
end $$;
create trigger documents_guard before insert or update or delete on public.documents
  for each row execute function private.documents_guard();
create trigger documents_audit after insert or update on public.documents
  for each row execute function private.audit_row();
revoke execute on function private.documents_guard() from public, anon, authenticated;

alter table public.documents enable row level security;
alter table public.document_counters enable row level security;
revoke all on public.documents, public.document_counters from anon, authenticated;
grant select on public.documents to authenticated;
create policy documents_select on public.documents for select to authenticated
  using (org_id = any ((select private.my_org_ids())::uuid[]));
-- document_counters: no grants, no policies → apps can't read or write it.

-- ================================================================ frozen copy of a job
-- What the customer got: garage (with PAN if saved), customer, vehicle, job, lines and totals. No payments
-- (they change later without changing the bill).
create or replace function private.job_snapshot(p_job public.jobs)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'v', 1,
    'garage', (select jsonb_build_object(
                 'name', o.name, 'phone', o.phone,
                 'address', nullif(concat_ws(', ', nullif(o.address, ''), nullif(o.municipality, ''), nullif(o.district, '')), ''),
                 'pan', d.pan, 'vat_registered', coalesce(d.vat_registered, false))
               from public.organizations o left join public.business_details d on d.org_id = o.id where o.id = p_job.org_id),
    'customer', (select jsonb_build_object('name', c.name, 'phone', c.phone) from public.customers c where c.id = p_job.customer_id),
    'vehicle', (select jsonb_build_object('plate', a.identifier_raw, 'make', a.attributes ->> 'make', 'model', a.attributes ->> 'model')
                from public.assets a where a.id = p_job.asset_id),
    'job', jsonb_build_object('number', p_job.number, 'complaint', p_job.complaint, 'odometer_km', p_job.odometer_km),
    'lines', coalesce((select jsonb_agg(jsonb_build_object(
                         'kind', l.kind, 'description', l.description, 'qty', l.qty, 'unit_price_paisa', l.unit_price_paisa,
                         'line_total_paisa', l.line_total_paisa, 'part_source', l.part_source) order by l.position, l.created_at)
                       from public.job_lines l where l.job_id = p_job.id), '[]'::jsonb),
    'subtotal_paisa', p_job.subtotal_paisa,
    'discount_paisa', p_job.discount_paisa,
    'total_paisa', p_job.total_paisa,
    'estimate_version', p_job.estimate_version);
$$;
revoke execute on function private.job_snapshot(public.jobs) from public, anon, authenticated;

-- Next number + the frozen document, in one go.
create or replace function private.issue_document(p_org uuid, p_kind text, p_job uuid, p_snapshot jsonb)
returns public.documents language plpgsql security definer set search_path = '' as $$
declare
  v_fy int := private.fiscal_year(now());
  v_no int;
  d public.documents;
begin
  if v_fy is null then raise exception 'calendar_out_of_range' using errcode = 'P0001'; end if;
  insert into public.document_counters as c (org_id, kind, fiscal_year, last_no) values (p_org, p_kind, v_fy, 1)
    on conflict (org_id, kind, fiscal_year) do update set last_no = c.last_no + 1
    returning c.last_no into v_no;
  insert into public.documents (org_id, kind, fiscal_year, number, job_id, snapshot, content_hash, total_paisa, issued_at, issued_by, check_token)
  values (p_org, p_kind, v_fy, v_no, p_job, p_snapshot, md5(p_snapshot::text), (p_snapshot ->> 'total_paisa')::bigint, now(), auth.uid(), '')
  returning * into d;
  return d;
end $$;
revoke execute on function private.issue_document(uuid, text, uuid, jsonb) from public, anon, authenticated;

-- The receipt for a job being delivered: unchanged → the same one; changed → the old one is cancelled
-- ("replaced") and the next number issued.
create or replace function private.issue_receipt(p_job public.jobs)
returns public.documents language plpgsql security definer set search_path = '' as $$
declare
  v_snap jsonb := private.job_snapshot(p_job);
  v_old public.documents;
  v_new public.documents;
begin
  select * into v_old from public.documents d
  where d.job_id = p_job.id and d.kind = 'receipt' and d.status = 'issued' order by d.issued_at desc limit 1;
  if v_old.id is not null and v_old.content_hash = md5(v_snap::text) then return v_old; end if;
  v_new := private.issue_document(p_job.org_id, 'receipt', p_job.id, v_snap);
  if v_old.id is not null then
    update public.documents set status = 'cancelled', cancel_reason = 'replaced', replaced_by = v_new.id where id = v_old.id;
  end if;
  return v_new;
end $$;
revoke execute on function private.issue_receipt(public.jobs) from public, anon, authenticated;

-- ================================================================ receipts follow the job
alter table public.jobs add column receipt_doc_id uuid references public.documents (id);
create index jobs_receipt_doc_idx on public.jobs (receipt_doc_id);
-- Receipt numbers now restart each fiscal year, so they are unique per business, kind and year (documents),
-- no longer per business for ever.
drop index public.jobs_org_receipt_uq;

-- jobs_before_write from 20261129000013 with: receipts issued as locked documents (at the end, after the totals),
-- and a cancelled job cancels its receipt.
create or replace function private.jobs_before_write()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_role public.member_role := private.member_role_in(new.org_id);
  v_doc public.documents;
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
    new.receipt_doc_id := null;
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
  new.receipt_doc_id := old.receipt_doc_id;

  if new.status is distinct from old.status then
    if not private.can_move_job(old.status, new.status, v_role) then
      raise exception 'status_not_allowed' using errcode = '42501';
    end if;
    if new.status = 'cancelled' and new.paid_paisa > 0 then
      raise exception 'void_payments_first' using errcode = 'P0001';
    end if;
    new.delivered_at := case when new.status = 'delivered' then now() end;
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

  -- Locked receipt at delivery (same one if nothing changed since the last delivery).
  if new.status = 'delivered' and old.status is distinct from 'delivered' then
    v_doc := private.issue_receipt(new);
    new.receipt_no := v_doc.number;
    new.receipt_doc_id := v_doc.id;
  elsif new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    update public.documents set status = 'cancelled', cancel_reason = 'job cancelled'
    where job_id = new.id and kind = 'receipt' and status = 'issued';
  end if;
  return new;
end $$;

-- ================================================================ estimates (shared or printed)
-- Returns the locked estimate for the job as it is now: the last one if nothing changed, else the next number.
create or replace function public.issue_estimate(p_job uuid)
returns public.documents language plpgsql security definer set search_path = '' as $$
declare
  j public.jobs;
  v_snap jsonb;
  v_old public.documents;
  v_new public.documents;
begin
  select * into j from public.jobs where id = p_job for update; -- one estimate number at a time per job
  if j.id is null or not private.is_member(j.org_id) then raise exception 'not_found' using errcode = 'P0002'; end if;
  if j.status not in ('received', 'working', 'waiting_parts', 'ready') then
    raise exception 'job_closed' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.job_lines l where l.job_id = j.id) then
    raise exception 'no_lines' using errcode = 'P0001';
  end if;
  v_snap := private.job_snapshot(j);
  select * into v_old from public.documents d
  where d.job_id = j.id and d.kind = 'estimate' and d.status = 'issued' order by d.issued_at desc limit 1;
  if v_old.id is not null and v_old.content_hash = md5(v_snap::text) then return v_old; end if;
  v_new := private.issue_document(j.org_id, 'estimate', j.id, v_snap);
  if v_old.id is not null then
    update public.documents set replaced_by = v_new.id where id = v_old.id; -- stays valid; a newer one exists
  end if;
  return v_new;
end $$;

-- A wrong estimate is cancelled with a reason (owner/manager). Receipts follow their job (reopen/cancel the job).
create or replace function public.cancel_document(p_doc uuid, p_reason text)
returns public.documents language plpgsql security definer set search_path = '' as $$
declare
  d public.documents;
begin
  select * into d from public.documents where id = p_doc for update;
  if d.id is null or not private.is_member(d.org_id) then raise exception 'not_found' using errcode = 'P0002'; end if;
  if not private.has_role(d.org_id, array['owner', 'manager']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if d.kind = 'receipt' then raise exception 'receipt_follows_job' using errcode = 'P0001'; end if;
  if d.status = 'cancelled' then raise exception 'already_cancelled' using errcode = 'P0001'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) not between 3 and 200 then
    raise exception 'reason_required' using errcode = 'P0001';
  end if;
  update public.documents set status = 'cancelled', cancel_reason = btrim(p_reason) where id = d.id returning * into d;
  return d;
end $$;

revoke execute on function public.issue_estimate(uuid), public.cancel_document(uuid, text) from public, anon;
grant execute on function public.issue_estimate(uuid), public.cancel_document(uuid, text) to authenticated;

-- ================================================================ QR check (anyone with the code)
-- Minimal facts to tell a genuine document from a fake or changed one. Never customer data.
create or replace function public.check_document(p_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  d public.documents;
  v_garage text;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{43}$' then return null; end if;
  select * into d from public.documents where check_token = p_token;
  if d.id is null then return null; end if;
  select o.name into v_garage from public.organizations o where o.id = d.org_id;
  return jsonb_build_object(
    'garage', v_garage, 'kind', d.kind, 'fiscal_year', d.fiscal_year, 'number', d.number,
    'issued_at', d.issued_at, 'status', d.status, 'cancelled_at', d.cancelled_at,
    'replaced', d.replaced_by is not null, 'total_paisa', d.total_paisa);
end $$;
revoke execute on function public.check_document(text) from public;
grant execute on function public.check_document(text) to anon, authenticated;

-- ================================================================ today's receipts move in (numbers unchanged)
-- Every job that ever got a receipt number, also reopened ones (they keep it if delivered again unchanged) and
-- cancelled ones (their receipt is kept as cancelled, so no number is ever used twice).
insert into public.documents (org_id, kind, fiscal_year, number, job_id, snapshot, content_hash, total_paisa, issued_at, issued_by, check_token)
select j.org_id, 'receipt', private.fiscal_year(coalesce(j.delivered_at, j.updated_at)), j.receipt_no, j.id, s.snap, md5(s.snap::text),
       j.total_paisa, coalesce(j.delivered_at, j.updated_at), null, ''
from public.jobs j
cross join lateral (select private.job_snapshot(j) as snap) s
where j.receipt_no is not null;
update public.documents d set status = 'cancelled', cancel_reason = 'job cancelled'
from public.jobs j where j.id = d.job_id and d.kind = 'receipt' and j.status = 'cancelled';

insert into public.document_counters (org_id, kind, fiscal_year, last_no)
select d.org_id, 'receipt', d.fiscal_year, max(d.number) from public.documents d group by d.org_id, d.fiscal_year;

-- Link each job to its receipt without running the job triggers (nothing else changes).
alter table public.jobs disable trigger user;
update public.jobs j set receipt_doc_id = d.id from public.documents d where d.job_id = j.id and d.kind = 'receipt';
alter table public.jobs enable trigger user;
