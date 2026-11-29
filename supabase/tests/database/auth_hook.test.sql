-- Step 1c: the dev Send-SMS hook refuses every number and is callable only by Supabase Auth.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(5);

select is(
  private.dev_block_sms('{"user":{"phone":"9779800000099"},"sms":{"otp":"000000"}}'::jsonb) -> 'error' ->> 'message',
  'sms_disabled_in_dev', 'hook refuses non-test numbers');
select is(
  (private.dev_block_sms('{}'::jsonb) -> 'error' ->> 'http_code')::int,
  403, 'hook answers 403');
select ok(has_function_privilege('supabase_auth_admin', 'private.dev_block_sms(jsonb)', 'execute'),
  'Supabase Auth can run the hook');
select ok(not has_function_privilege('authenticated', 'private.dev_block_sms(jsonb)', 'execute'),
  'signed-in users cannot run the hook');
select ok(not has_function_privilege('anon', 'private.dev_block_sms(jsonb)', 'execute'),
  'anonymous users cannot run the hook');

select * from finish();
rollback;
