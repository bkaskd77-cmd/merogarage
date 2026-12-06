-- Garage depth Part A fix: each confirmation gets the exact clock time (not the transaction start), so
-- "the newest confirmation counts" is never a tie when two are made close together. Same function otherwise.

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

  insert into public.balance_confirmations (org_id, job_id, document_id, amount_paisa, pay_days, pay_by, confirmed_at)
  values (v_job.org_id, v_job.id, v_job.receipt_doc_id, v_job.balance_paisa, p_days, v_today + p_days, clock_timestamp())
  returning id into v_id;
  perform private.write_audit(v_job.org_id, 'create', 'balance_confirmations', v_id,
    jsonb_build_object('job_id', v_job.id, 'amount_paisa', v_job.balance_paisa, 'pay_by', v_today + p_days, 'via', 'link'));
  return 'confirmed';
end $$;
