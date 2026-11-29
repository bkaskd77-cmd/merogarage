-- Step 1c (DEV ONLY): a Send-SMS auth hook that never sends anything.
-- Dev login uses fixed test numbers. Supabase skips SMS for those, so this hook never runs for them.
-- Every other number is refused here, so the dev project can never text a real person
-- or create an account for one (rule 11: no real data in dev).
-- Prod will use the real SMS provider instead (HTTP hook, Step 5). Never enable this hook in prod.

create or replace function private.dev_block_sms(event jsonb)
returns jsonb language plpgsql set search_path = '' as $$
begin
  -- Never read, store or log the phone number or the code.
  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 403,
    'message', 'sms_disabled_in_dev'));
end $$;

revoke execute on function private.dev_block_sms(jsonb) from public, anon, authenticated;
grant usage on schema private to supabase_auth_admin;
grant execute on function private.dev_block_sms(jsonb) to supabase_auth_admin;
