-- Index every foreign key (CLAUDE.md "Built for scale"; Supabase performance advisor lint 0001).
-- Additive only. The composite (customer_id, org_id) index replaces the single-column one.
create index if not exists assets_customer_org_idx on public.assets (customer_id, org_id);
drop index if exists public.assets_customer_idx;
create index if not exists consents_customer_org_idx on public.consents (customer_id, org_id);
create index if not exists assets_created_by_idx on public.assets (created_by);
create index if not exists customers_created_by_idx on public.customers (created_by);
create index if not exists consents_granted_by_idx on public.consents (granted_by);
create index if not exists consents_revoked_by_idx on public.consents (revoked_by);
create index if not exists invites_invited_by_idx on public.invites (invited_by);
create index if not exists organizations_created_by_idx on public.organizations (created_by);
