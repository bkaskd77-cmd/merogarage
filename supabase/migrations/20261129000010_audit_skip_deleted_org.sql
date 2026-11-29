-- Fix for 20261129000009: cascaded deletes are audited at the end of the statement (trigger depth 1),
-- so the depth check didn't help. Skip the audit entry when the garage itself no longer exists.
create or replace function private.audit_row()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_changed jsonb;
  n jsonb;
  o jsonb;
  v_action text := 'update';
begin
  if tg_op = 'INSERT' then
    perform private.write_audit(new.org_id, 'create', tg_table_name, new.id, null);
    return null;
  end if;
  if tg_op = 'DELETE' then
    -- Part of deleting the whole garage: the garage row is already gone, so there is nothing to log against.
    if not exists (select 1 from public.organizations o where o.id = old.org_id) then return null; end if;
    perform private.write_audit(old.org_id, 'delete', tg_table_name, old.id, null);
    return null;
  end if;
  n := to_jsonb(new);
  o := to_jsonb(old);
  select coalesce(jsonb_agg(nk.key order by nk.key), '[]'::jsonb) into v_changed
  from jsonb_each(n) nk join jsonb_each(o) ok using (key)
  where nk.value is distinct from ok.value
    and nk.key not in ('updated_at', 'subtotal_paisa', 'total_paisa', 'estimate_version');
  if v_changed = '[]'::jsonb then return null; end if;
  if n ->> 'archived_at' is not null and o ->> 'archived_at' is null then v_action := 'archive';
  elsif n ->> 'revoked_at' is not null and o ->> 'revoked_at' is null then v_action := 'revoke';
  end if;
  perform private.write_audit(new.org_id, v_action, tg_table_name, new.id, jsonb_build_object('changed', v_changed));
  return null;
end $$;
