-- Faster row-level security for big garages (20,000 vehicles: ~650 ms → target well under 100 ms).
-- Old policies called private.is_member(org_id) once per row. The new ones read the user's garages
-- once per query ((select …) runs as an initplan) and compare with = any(). Same rules, same tests.

create or replace function private.my_org_ids()
returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(m.org_id), '{}'::uuid[])
  from public.members m
  where m.user_id = auth.uid() and m.active;
$$;
revoke execute on function private.my_org_ids() from public, anon;
grant execute on function private.my_org_ids() to authenticated;

drop policy customers_select on public.customers;
drop policy customers_insert on public.customers;
drop policy customers_update on public.customers;
create policy customers_select on public.customers for select to authenticated
  using (org_id = any ((select private.my_org_ids())::uuid[]));
create policy customers_insert on public.customers for insert to authenticated
  with check (org_id = any ((select private.my_org_ids())::uuid[]));
create policy customers_update on public.customers for update to authenticated
  using (org_id = any ((select private.my_org_ids())::uuid[])) with check (org_id = any ((select private.my_org_ids())::uuid[]));

drop policy assets_select on public.assets;
drop policy assets_insert on public.assets;
drop policy assets_update on public.assets;
create policy assets_select on public.assets for select to authenticated
  using (org_id = any ((select private.my_org_ids())::uuid[]));
create policy assets_insert on public.assets for insert to authenticated
  with check (org_id = any ((select private.my_org_ids())::uuid[]));
create policy assets_update on public.assets for update to authenticated
  using (org_id = any ((select private.my_org_ids())::uuid[])) with check (org_id = any ((select private.my_org_ids())::uuid[]));

drop policy consents_select on public.consents;
drop policy consents_insert on public.consents;
drop policy consents_update on public.consents;
create policy consents_select on public.consents for select to authenticated
  using (org_id = any ((select private.my_org_ids())::uuid[]));
create policy consents_insert on public.consents for insert to authenticated
  with check (org_id = any ((select private.my_org_ids())::uuid[]));
create policy consents_update on public.consents for update to authenticated
  using (org_id = any ((select private.my_org_ids())::uuid[])) with check (org_id = any ((select private.my_org_ids())::uuid[]));
