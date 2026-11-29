-- Step 2: customers & vehicles (spec: docs/specs/step2-customers-vehicles.md).
-- Generic core (rule 10): customers + assets. A vehicle is asset_type 'vehicle'; its plate is the
-- generic identifier (identifier_raw / identifier_key). Vehicle fields live in assets.attributes.
-- Writes go through RLS (security invoker); the plate key, global link and archive rule are
-- enforced by triggers, so the app is never trusted.

-- ================================================================ plate normalizer
-- MUST stay identical to packages/core/src/plate.ts. Both run packages/core/test/fixtures/plates.json.
create or replace function private.plate_key(p_raw text)
returns text language plpgsql immutable parallel safe set search_path = '' as $$
declare
  s text;
  m text[];
  tok text;
  parts text[] := '{}';
  has_letter boolean := false;
  has_digit boolean := false;
  k text;
  dev constant jsonb := '{"मे":"ME","को":"KO","स":"SA","ज":"JA","बा":"BA","ब":"BA","ना":"NA","ग":"GA","लु":"LU","ध":"DHA","रा":"RA","भे":"BHE","क":"KA","से":"SE","म":"MA","च":"CHA","प":"PA","ख":"KHA","फ":"PHA","झ":"JHA","घ":"GHA","ञ":"NYA","य":"YA"}';
  lat constant jsonb := '{"CA":"CHA","CH":"CHA","FA":"PHA","PH":"PHA","DH":"DHA","BH":"BHE","JH":"JHA","KH":"KHA","GH":"GHA","NY":"NYA"}';
begin
  if p_raw is null then return null; end if;
  s := upper(translate(normalize(p_raw, nfc), '०१२३४५६७८९', '0123456789'));
  s := regexp_replace(s, '(कोशी|कोसी|KOSHI|KOSI)\s*(प्रदेश|PRADESH|PROVINCE)?', ' P1 ', 'g');
  s := regexp_replace(s, '(मधेश|मधेस|MADHESH|MADHES)\s*(प्रदेश|PRADESH|PROVINCE)?', ' P2 ', 'g');
  s := regexp_replace(s, '(बागमती|BAGMATI)\s*(प्रदेश|PRADESH|PROVINCE)?', ' P3 ', 'g');
  s := regexp_replace(s, '(गण्डकी|गंडकी|GANDAKI)\s*(प्रदेश|PRADESH|PROVINCE)?', ' P4 ', 'g');
  s := regexp_replace(s, '(लुम्बिनी|लुम्बिनि|LUMBINI)\s*(प्रदेश|PRADESH|PROVINCE)?', ' P5 ', 'g');
  s := regexp_replace(s, '(कर्णाली|कर्नाली|KARNALI)\s*(प्रदेश|PRADESH|PROVINCE)?', ' P6 ', 'g');
  s := regexp_replace(s, '(सुदूरपश्चिम|सुदुरपश्चिम|SUDURPASHCHIM|SUDURPASCHIM|SUDURPACHHIM)\s*(प्रदेश|PRADESH|PROVINCE)?', ' P7 ', 'g');
  s := regexp_replace(s, '(प्रदेश|प्र\.?|PRADESH|PROVINCE|PRA\.?)\s*(नं\.?|NO\.?|NUMBER)?\s*([1-7])', ' P\3 ', 'g');
  s := regexp_replace(s, '(प्रदेश|PRADESH|PROVINCE)', ' ', 'g');
  for m in
    select regexp_matches(s,
      '[0-9]+|[A-Z]+|(?:[क-ह]़?्)*[क-ह]़?[ा-ौ]?[ँ-ः]?|[ऄ-औ][ँ-ः]?',
      'g')
  loop
    tok := m[1];
    if tok ~ '^[0-9]+$' then
      tok := coalesce(nullif(ltrim(tok, '0'), ''), '0');
      has_digit := true;
    elsif tok ~ '^[A-Z]+$' then
      tok := coalesce(lat ->> tok, tok);
      has_letter := true;
    else
      tok := coalesce(dev ->> tok, tok);
      has_letter := true;
    end if;
    parts := parts || tok;
  end loop;
  if not (has_letter and has_digit) then return null; end if;
  k := array_to_string(parts, '-');
  if char_length(k) > 40 then return null; end if;
  return k;
end $$;

-- ================================================================ tables
create table public.customers (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 80),
  phone       text not null check (phone ~ '^\+9779[678][0-9]{8}$'),
  notes       text check (notes is null or char_length(notes) <= 500),
  archived_at timestamptz,
  created_by  uuid default auth.uid() references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, org_id)
);
create unique index customers_org_phone_uq on public.customers (org_id, phone) where archived_at is null;
create index customers_org_created_idx on public.customers (org_id, created_at desc);

-- Cross-garage vehicle identity by plate. No personal data. Written only by the server;
-- nothing here is readable by apps (cross-garage history comes later, consent-based).
create table public.global_vehicles (
  id         uuid primary key default gen_random_uuid(),
  plate_key  text not null unique check (char_length(plate_key) between 3 and 40),
  created_at timestamptz not null default now()
);

create table public.assets (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations (id) on delete cascade,
  customer_id       uuid not null,
  asset_type        text not null default 'vehicle' check (asset_type in ('vehicle')),
  identifier_raw    text not null check (char_length(btrim(identifier_raw)) between 2 and 40),
  identifier_key    text not null,
  attributes        jsonb not null default '{}'::jsonb check (jsonb_typeof(attributes) = 'object'),
  global_vehicle_id uuid references public.global_vehicles (id),
  notes             text check (notes is null or char_length(notes) <= 500),
  archived_at       timestamptz,
  created_by        uuid default auth.uid() references auth.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  foreign key (customer_id, org_id) references public.customers (id, org_id)
);
create unique index assets_org_ident_uq on public.assets (org_id, asset_type, identifier_key) where archived_at is null;
create index assets_org_updated_idx on public.assets (org_id, updated_at desc);
create index assets_customer_idx on public.assets (customer_id);
create index assets_global_idx on public.assets (global_vehicle_id);

create type public.consent_scope as enum ('reminders', 'history_share');
create table public.consents (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  customer_id uuid not null,
  scope       public.consent_scope not null,
  source      text not null default 'in_person' check (source in ('in_person')),
  granted_at  timestamptz not null default now(),
  granted_by  uuid default auth.uid() references auth.users (id) on delete set null,
  revoked_at  timestamptz,
  revoked_by  uuid references auth.users (id) on delete set null,
  foreign key (customer_id, org_id) references public.customers (id, org_id) on delete cascade
);
create unique index consents_active_uq on public.consents (customer_id, scope) where revoked_at is null;
create index consents_org_idx on public.consents (org_id);

-- ================================================================ triggers
create trigger customers_updated_at before update on public.customers
  for each row execute function private.set_updated_at();
create trigger assets_updated_at before update on public.assets
  for each row execute function private.set_updated_at();

-- Archive (and un-archive) only by owner/manager. Applies to customers and assets.
create or replace function private.guard_archive()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.archived_at is distinct from old.archived_at
     and not private.has_role(old.org_id, array['owner', 'manager']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger customers_guard_archive before update on public.customers
  for each row execute function private.guard_archive();

-- Vehicle rules: server-side plate key, attribute check, global link. Never trusts the app.
create or replace function private.assets_prepare()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  a jsonb := new.attributes;
begin
  if tg_op = 'UPDATE' and new.archived_at is distinct from old.archived_at
     and not private.has_role(old.org_id, array['owner', 'manager']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  new.identifier_raw := btrim(new.identifier_raw);
  if new.asset_type = 'vehicle' then
    new.identifier_key := private.plate_key(new.identifier_raw);
    if new.identifier_key is null then
      raise exception 'plate_invalid' using errcode = 'P0001';
    end if;
    if exists (select 1 from jsonb_object_keys(a) as k(key) where k.key not in ('kind', 'fuel', 'make', 'model'))
       or coalesce(a ->> 'kind', '') not in ('two_wheeler', 'car', 'other')
       or coalesce(a ->> 'fuel', '') not in ('petrol', 'electric', 'diesel')
       or (a -> 'make' is not null and (jsonb_typeof(a -> 'make') <> 'string' or char_length(btrim(a ->> 'make')) not between 1 and 40))
       or (a -> 'model' is not null and (jsonb_typeof(a -> 'model') <> 'string' or char_length(btrim(a ->> 'model')) not between 1 and 60))
    then
      raise exception 'attributes_invalid' using errcode = 'P0001';
    end if;
    if tg_op = 'INSERT' or new.identifier_key is distinct from old.identifier_key then
      insert into public.global_vehicles (plate_key) values (new.identifier_key)
        on conflict (plate_key) do nothing;
      select g.id into new.global_vehicle_id from public.global_vehicles g where g.plate_key = new.identifier_key;
    end if;
  end if;
  return new;
end $$;
create trigger assets_prepare before insert or update on public.assets
  for each row execute function private.assets_prepare();

-- Consents: record who granted/withdrew; a withdrawn consent can't be revived (grant a new one).
create or replace function private.consents_prepare()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.granted_by := auth.uid();
    new.granted_at := now();
    new.revoked_at := null;
    new.revoked_by := null;
  else
    if old.revoked_at is not null then
      raise exception 'consent_already_revoked' using errcode = 'P0001';
    end if;
    if new.revoked_at is not null then
      new.revoked_at := now();
      new.revoked_by := auth.uid();
    end if;
  end if;
  return new;
end $$;
create trigger consents_prepare before insert or update on public.consents
  for each row execute function private.consents_prepare();

-- Audit every create/change. Stores which fields changed, not their values (less personal data).
create or replace function private.audit_row()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_changed jsonb;
  n jsonb := to_jsonb(new);
  o jsonb;
  v_action text := 'update';
begin
  if tg_op = 'INSERT' then
    perform private.write_audit(new.org_id, 'create', tg_table_name, new.id, null);
    return null;
  end if;
  o := to_jsonb(old);
  select coalesce(jsonb_agg(nk.key order by nk.key), '[]'::jsonb) into v_changed
  from jsonb_each(n) nk join jsonb_each(o) ok using (key)
  where nk.value is distinct from ok.value and nk.key <> 'updated_at';
  if v_changed = '[]'::jsonb then return null; end if;
  if n ->> 'archived_at' is not null and o ->> 'archived_at' is null then v_action := 'archive';
  elsif n ->> 'revoked_at' is not null and o ->> 'revoked_at' is null then v_action := 'revoke';
  end if;
  perform private.write_audit(new.org_id, v_action, tg_table_name, new.id, jsonb_build_object('changed', v_changed));
  return null;
end $$;
create trigger customers_audit after insert or update on public.customers
  for each row execute function private.audit_row();
create trigger assets_audit after insert or update on public.assets
  for each row execute function private.audit_row();
create trigger consents_audit after insert or update on public.consents
  for each row execute function private.audit_row();

revoke execute on function private.guard_archive(), private.assets_prepare(), private.consents_prepare(),
  private.audit_row() from public, anon, authenticated;
revoke execute on function private.plate_key(text) from public, anon;
grant execute on function private.plate_key(text) to authenticated;

-- ================================================================ row-level security
alter table public.customers enable row level security;
alter table public.assets enable row level security;
alter table public.consents enable row level security;
alter table public.global_vehicles enable row level security;

revoke all on public.customers, public.assets, public.consents, public.global_vehicles from anon, authenticated;
grant select on public.customers, public.assets, public.consents to authenticated;
grant insert (org_id, name, phone, notes) on public.customers to authenticated;
grant update (name, phone, notes, archived_at) on public.customers to authenticated;
grant insert (org_id, customer_id, asset_type, identifier_raw, attributes, notes) on public.assets to authenticated;
grant update (customer_id, identifier_raw, attributes, notes, archived_at) on public.assets to authenticated;
grant insert (org_id, customer_id, scope) on public.consents to authenticated;
grant update (revoked_at) on public.consents to authenticated;

-- Every active staff member of the garage may read and write (all roles have customer.write).
create policy customers_select on public.customers for select to authenticated using (private.is_member(org_id));
create policy customers_insert on public.customers for insert to authenticated with check (private.is_member(org_id));
create policy customers_update on public.customers for update to authenticated
  using (private.is_member(org_id)) with check (private.is_member(org_id));
create policy assets_select on public.assets for select to authenticated using (private.is_member(org_id));
create policy assets_insert on public.assets for insert to authenticated with check (private.is_member(org_id));
create policy assets_update on public.assets for update to authenticated
  using (private.is_member(org_id)) with check (private.is_member(org_id));
create policy consents_select on public.consents for select to authenticated using (private.is_member(org_id));
create policy consents_insert on public.consents for insert to authenticated with check (private.is_member(org_id));
create policy consents_update on public.consents for update to authenticated
  using (private.is_member(org_id)) with check (private.is_member(org_id));
-- global_vehicles: RLS on, no policies, no grants → apps can't read or write it.

-- ================================================================ app functions (security invoker: RLS applies)
-- Add a vehicle (and its customer, found by phone or created) in one step.
create or replace function public.add_vehicle(
  p_org uuid, p_plate text, p_attributes jsonb, p_phone text, p_name text, p_reminder_consent boolean default false
) returns table (asset_id uuid, customer_id uuid, existed boolean)
language plpgsql security invoker set search_path = '' as $$
declare
  v_key text := private.plate_key(btrim(p_plate));
  v_cust uuid;
  v_asset uuid;
begin
  if v_key is null then raise exception 'plate_invalid' using errcode = 'P0001'; end if;
  if not private.is_member(p_org) then raise exception 'forbidden' using errcode = '42501'; end if;
  select a.id, a.customer_id into v_asset, v_cust from public.assets a
  where a.org_id = p_org and a.asset_type = 'vehicle' and a.identifier_key = v_key and a.archived_at is null;
  if v_asset is not null then
    return query select v_asset, v_cust, true;
    return;
  end if;
  select c.id into v_cust from public.customers c
  where c.org_id = p_org and c.phone = p_phone and c.archived_at is null;
  if v_cust is null then
    insert into public.customers (org_id, name, phone) values (p_org, btrim(p_name), p_phone)
    returning id into v_cust;
  end if;
  insert into public.assets (org_id, customer_id, asset_type, identifier_raw, attributes)
  values (p_org, v_cust, 'vehicle', p_plate, coalesce(p_attributes, '{}'::jsonb))
  returning id into v_asset;
  if coalesce(p_reminder_consent, false) and not exists (
    select 1 from public.consents x where x.customer_id = v_cust and x.scope = 'reminders' and x.revoked_at is null
  ) then
    insert into public.consents (org_id, customer_id, scope) values (p_org, v_cust, 'reminders');
  end if;
  return query select v_asset, v_cust, false;
end $$;

-- One search box: plate (any style), plate digits, phone (or its digits) or name. Paged, max 50.
create or replace function public.search_assets(p_org uuid, p_q text default '', p_limit int default 20, p_offset int default 0)
returns table (
  asset_id uuid, identifier_raw text, identifier_key text, attributes jsonb,
  customer_id uuid, customer_name text, customer_phone text, updated_at timestamptz
)
language plpgsql stable security invoker set search_path = '' as $$
declare
  q   text := left(btrim(translate(coalesce(p_q, ''), '०१२३४५६७८९', '0123456789')), 60);
  lim int  := least(greatest(coalesce(p_limit, 20), 1), 50);
  off int  := least(greatest(coalesce(p_offset, 0), 0), 10000);
  qd  text;
  k   text;
  qn  text;
  ql  text;
begin
  qd := regexp_replace(q, '[\s()+.-]', '', 'g');
  if q <> '' and qd ~ '^[0-9]+$' then
    if char_length(qd) = 13 and qd like '977%' then qd := substr(qd, 4); end if;
    qn := coalesce(nullif(ltrim(qd, '0'), ''), '0');
  elsif q <> '' then
    k := private.plate_key(q);
    ql := upper(regexp_replace(q, '[^A-Za-z]', '', 'g'));
    if ql = '' or q !~ '^[A-Za-z\s.-]+$' then ql := null; end if;
    q := replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_');
  end if;
  return query
    select a.id, a.identifier_raw, a.identifier_key, a.attributes, c.id, c.name, c.phone, a.updated_at
    from public.assets a
    join public.customers c on c.id = a.customer_id
    where a.org_id = p_org and a.archived_at is null
      and (
        q = ''
        or (qn is not null and (c.phone like '%' || qd || '%' or a.identifier_key like '%' || qn || '%'))
        or (qn is null and (
              (k is not null and a.identifier_key like k || '%')
              or (ql is not null and a.identifier_key like ql || '%')
              or c.name ilike '%' || q || '%'))
      )
    order by a.updated_at desc, a.id
    limit lim offset off;
end $$;

-- Vehicle sold: move it to another customer of the same garage (found by phone or created).
create or replace function public.change_vehicle_owner(p_asset uuid, p_phone text, p_name text)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_org uuid;
  v_cust uuid;
begin
  select a.org_id into v_org from public.assets a where a.id = p_asset;
  if v_org is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  select c.id into v_cust from public.customers c
  where c.org_id = v_org and c.phone = p_phone and c.archived_at is null;
  if v_cust is null then
    insert into public.customers (org_id, name, phone) values (v_org, btrim(p_name), p_phone)
    returning id into v_cust;
  end if;
  update public.assets set customer_id = v_cust where id = p_asset;
  return v_cust;
end $$;

-- Grant or withdraw SMS reminder consent for a customer.
create or replace function public.set_reminder_consent(p_customer uuid, p_granted boolean)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  v_org uuid;
begin
  select c.org_id into v_org from public.customers c where c.id = p_customer;
  if v_org is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if p_granted then
    if not exists (select 1 from public.consents x
                   where x.customer_id = p_customer and x.scope = 'reminders' and x.revoked_at is null) then
      insert into public.consents (org_id, customer_id, scope) values (v_org, p_customer, 'reminders');
    end if;
  else
    update public.consents set revoked_at = now()
    where customer_id = p_customer and scope = 'reminders' and revoked_at is null;
  end if;
end $$;

revoke execute on function public.add_vehicle(uuid, text, jsonb, text, text, boolean),
  public.search_assets(uuid, text, int, int), public.change_vehicle_owner(uuid, text, text),
  public.set_reminder_consent(uuid, boolean) from public, anon;
grant execute on function public.add_vehicle(uuid, text, jsonb, text, text, boolean),
  public.search_assets(uuid, text, int, int), public.change_vehicle_owner(uuid, text, text),
  public.set_reminder_consent(uuid, boolean) to authenticated;
