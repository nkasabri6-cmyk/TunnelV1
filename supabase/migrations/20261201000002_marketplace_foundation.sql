-- TUNNEL marketplace foundation: categories, vendor onboarding, commissions, feature flags, terms.

-- ---------------------------------------------------------------------------
-- Categories (trilingual, hierarchical)
-- ---------------------------------------------------------------------------
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.categories(id) on delete restrict,
  slug citext not null unique check (slug ~ '^[a-z0-9-]{2,60}$'),
  name_he text not null,
  name_ar text not null,
  name_en text not null,
  description_he text,
  description_ar text,
  description_en text,
  -- 'product' | 'service' | 'mixed': drives which order engine applies
  offering_kind text not null default 'mixed' check (offering_kind in ('product','service','mixed')),
  icon text,
  sort int not null default 100,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create index categories_parent_idx on public.categories(parent_id, sort);

alter table public.categories enable row level security;
create policy categories_public_read on public.categories for select to anon, authenticated
  using (is_active or public.is_platform_staff());
create policy categories_admin_write on public.categories for all to authenticated
  using (public.is_platform_staff(array['admin']::public.platform_role[]))
  with check (public.is_platform_staff(array['admin']::public.platform_role[]));

-- ---------------------------------------------------------------------------
-- Terms versions & acceptances (legal traceability)
-- ---------------------------------------------------------------------------
create table public.terms_versions (
  id uuid primary key default gen_random_uuid(),
  doc_key text not null check (doc_key in ('customer_terms','vendor_agreement','privacy','cookies','refunds','commissions','community')),
  version text not null,
  is_current boolean not null default false,
  published_at timestamptz not null default now(),
  unique (doc_key, version)
);
create unique index terms_one_current on public.terms_versions(doc_key) where is_current;

create table public.terms_acceptances (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  org_id uuid references public.organizations(id) on delete cascade,
  terms_version_id uuid not null references public.terms_versions(id),
  accepted_at timestamptz not null default now(),
  unique (user_id, terms_version_id, org_id)
);

alter table public.terms_versions enable row level security;
alter table public.terms_acceptances enable row level security;
create policy terms_read on public.terms_versions for select to anon, authenticated using (true);
create policy terms_admin on public.terms_versions for all to authenticated
  using (public.is_platform_staff(array['admin']::public.platform_role[]))
  with check (public.is_platform_staff(array['admin']::public.platform_role[]));
create policy acceptances_self_read on public.terms_acceptances for select to authenticated
  using (user_id = auth.uid() or public.is_platform_staff());
create policy acceptances_self_insert on public.terms_acceptances for insert to authenticated
  with check (user_id = auth.uid() and (org_id is null or public.is_org_member(org_id)));

-- ---------------------------------------------------------------------------
-- Vendor applications (section 23)
-- ---------------------------------------------------------------------------
create type public.legal_entity as enum ('exempt_dealer', 'licensed_dealer', 'company', 'nonprofit', 'other');

create table public.vendor_applications (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  submitted_by uuid not null references public.profiles(id),
  status public.vendor_status not null default 'pending',
  legal_entity public.legal_entity not null,
  legal_name text not null check (char_length(legal_name) between 2 and 160),
  tax_id text not null check (tax_id ~ '^[0-9]{8,9}$'),
  owner_name text not null,
  contact_email citext not null,
  contact_phone text not null check (contact_phone ~ '^[0-9+\- ]{9,16}$'),
  business_types public.business_type[] not null,
  category_ids uuid[] not null check (cardinality(category_ids) between 1 and 20),
  service_areas text[] not null default '{}',
  portfolio_urls text[] not null default '{}',
  website text,
  socials jsonb not null default '{}',
  about text check (about is null or char_length(about) <= 2000),
  terms_version_id uuid references public.terms_versions(id),
  reviewer_id uuid references public.profiles(id),
  review_note text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index vendor_app_one_open on public.vendor_applications(org_id)
  where status in ('pending', 'needs_info');
create trigger vendor_app_touch before update on public.vendor_applications
  for each row execute function public.touch_updated_at();

alter table public.vendor_applications enable row level security;
create policy vendor_app_select on public.vendor_applications for select to authenticated
  using (public.has_org_permission(org_id, 'vendor.manage') or public.is_platform_staff());
-- writes through RPCs

-- Israeli business-number check digit (ת.ז / ח.פ use the same Luhn-like algorithm)
create or replace function public.is_valid_il_id(p text)
returns boolean language plpgsql immutable set search_path = public as $$
declare s int := 0; d int; i int; v text;
begin
  if p !~ '^[0-9]{5,9}$' then return false; end if;
  v := lpad(p, 9, '0');
  for i in 1..9 loop
    d := substr(v, i, 1)::int * (case when i % 2 = 1 then 1 else 2 end);
    if d > 9 then d := d - 9; end if;
    s := s + d;
  end loop;
  return s % 10 = 0;
end; $$;

create or replace function public.submit_vendor_application(p_org uuid, p jsonb)
returns public.vendor_applications language plpgsql security definer set search_path = public as $$
declare v_app public.vendor_applications; v_terms uuid; v_status public.vendor_status;
begin
  if not public.has_org_permission(p_org, 'vendor.manage') then raise exception 'forbidden'; end if;
  select vendor_status into v_status from public.organizations where id = p_org;
  if v_status in ('approved', 'pending') then raise exception 'application already % ', v_status; end if;
  if v_status = 'suspended' then raise exception 'workspace suspended from selling'; end if;
  if not public.is_valid_il_id(p->>'tax_id') then raise exception 'invalid tax id'; end if;
  if (select count(*) from public.categories c where c.is_active and c.id = any(
        array(select jsonb_array_elements_text(p->'category_ids'))::uuid[]))
     <> jsonb_array_length(p->'category_ids') then
    raise exception 'unknown categories';
  end if;
  select id into v_terms from public.terms_versions where doc_key = 'vendor_agreement' and is_current;
  if v_terms is null then raise exception 'vendor agreement not published'; end if;
  if coalesce((p->>'accept_terms')::boolean, false) is not true then raise exception 'terms must be accepted'; end if;

  -- an application in needs_info is updated in place; otherwise a new one is created
  select * into v_app from public.vendor_applications where org_id = p_org and status = 'needs_info';
  if v_app.id is not null then
    update public.vendor_applications set
      status = 'pending', legal_entity = (p->>'legal_entity')::public.legal_entity,
      legal_name = p->>'legal_name', tax_id = p->>'tax_id', owner_name = p->>'owner_name',
      contact_email = p->>'contact_email', contact_phone = p->>'contact_phone',
      business_types = array(select jsonb_array_elements_text(p->'business_types'))::public.business_type[],
      category_ids = array(select jsonb_array_elements_text(p->'category_ids'))::uuid[],
      service_areas = array(select jsonb_array_elements_text(coalesce(p->'service_areas','[]'))),
      portfolio_urls = array(select jsonb_array_elements_text(coalesce(p->'portfolio_urls','[]'))),
      website = nullif(p->>'website',''), about = nullif(p->>'about',''),
      socials = coalesce(p->'socials','{}'), terms_version_id = v_terms, submitted_by = auth.uid()
    where id = v_app.id returning * into v_app;
  else
    insert into public.vendor_applications(
      org_id, submitted_by, legal_entity, legal_name, tax_id, owner_name, contact_email, contact_phone,
      business_types, category_ids, service_areas, portfolio_urls, website, socials, about, terms_version_id)
    values (
      p_org, auth.uid(), (p->>'legal_entity')::public.legal_entity, p->>'legal_name', p->>'tax_id',
      p->>'owner_name', p->>'contact_email', p->>'contact_phone',
      array(select jsonb_array_elements_text(p->'business_types'))::public.business_type[],
      array(select jsonb_array_elements_text(p->'category_ids'))::uuid[],
      array(select jsonb_array_elements_text(coalesce(p->'service_areas','[]'))),
      array(select jsonb_array_elements_text(coalesce(p->'portfolio_urls','[]'))),
      nullif(p->>'website',''), coalesce(p->'socials','{}'), nullif(p->>'about',''), v_terms)
    returning * into v_app;
  end if;

  insert into public.terms_acceptances(user_id, org_id, terms_version_id)
  values (auth.uid(), p_org, v_terms) on conflict do nothing;

  perform set_config('tunnel.internal', 'on', true);
  update public.organizations set vendor_status = 'pending' where id = p_org;
  perform set_config('tunnel.internal', 'off', true);
  perform public.log_audit(p_org, 'vendor.apply', 'vendor_application', v_app.id::text, '{}');
  return v_app;
end; $$;

create or replace function public.review_vendor_application(p_app uuid, p_decision public.vendor_status, p_note text)
returns public.vendor_applications language plpgsql security definer set search_path = public as $$
declare v_app public.vendor_applications;
begin
  if not public.is_platform_staff(array['admin','support']::public.platform_role[]) then raise exception 'forbidden'; end if;
  if p_decision not in ('approved','rejected','needs_info','suspended') then raise exception 'invalid decision'; end if;
  if p_decision in ('rejected','needs_info') and coalesce(trim(p_note),'') = '' then
    raise exception 'a note is required for this decision';
  end if;
  update public.vendor_applications
     set status = p_decision, reviewer_id = auth.uid(), review_note = p_note, reviewed_at = now()
   where id = p_app returning * into v_app;
  if v_app.id is null then raise exception 'application not found'; end if;
  update public.organizations set vendor_status = p_decision,
         business_types = case when p_decision = 'approved'
           then (select array_agg(distinct t) from unnest(business_types || v_app.business_types) t)
           else business_types end
   where id = v_app.org_id;
  perform public.log_audit(v_app.org_id, 'vendor.review', 'vendor_application', v_app.id::text,
    jsonb_build_object('decision', p_decision, 'note', p_note));
  return v_app;
end; $$;

grant execute on function public.submit_vendor_application(uuid, jsonb) to authenticated;
grant execute on function public.review_vendor_application(uuid, public.vendor_status, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Commission engine (section 22). Resolution: vendor > category > global, newest active wins.
-- ---------------------------------------------------------------------------
create table public.commission_rules (
  id uuid primary key default gen_random_uuid(),
  scope text not null check (scope in ('global','category','vendor')),
  category_id uuid references public.categories(id) on delete cascade,
  org_id uuid references public.organizations(id) on delete cascade,
  rate_bps int not null check (rate_bps between 0 and 5000), -- basis points: 1000 = 10%
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  note text,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  check ((scope = 'global' and category_id is null and org_id is null)
      or (scope = 'category' and category_id is not null and org_id is null)
      or (scope = 'vendor' and org_id is not null)),
  check (ends_at is null or ends_at > starts_at)
);

alter table public.commission_rules enable row level security;
create policy commission_staff on public.commission_rules for all to authenticated
  using (public.is_platform_staff(array['admin','finance']::public.platform_role[]))
  with check (public.is_platform_staff(array['admin','finance']::public.platform_role[]));
create policy commission_vendor_read on public.commission_rules for select to authenticated
  using (scope = 'global' or (org_id is not null and public.has_org_permission(org_id, 'finance.view')));

create or replace function public.resolve_commission_bps(p_vendor uuid, p_category uuid, p_at timestamptz default now())
returns int language sql stable security definer set search_path = public as $$
  with recursive cat_chain as (
    select id, parent_id, 0 as depth from public.categories where id = p_category
    union all
    select c.id, c.parent_id, cc.depth + 1 from public.categories c join cat_chain cc on c.id = cc.parent_id
  )
  select rate_bps from (
    select r.rate_bps, 1 as prio, 0 as depth, r.starts_at from public.commission_rules r
      where r.scope = 'vendor' and r.org_id = p_vendor
        and (r.category_id is null or r.category_id in (select id from cat_chain))
        and r.starts_at <= p_at and (r.ends_at is null or r.ends_at > p_at)
    union all
    select r.rate_bps, 2, cc.depth, r.starts_at from public.commission_rules r join cat_chain cc on cc.id = r.category_id
      where r.scope = 'category' and r.starts_at <= p_at and (r.ends_at is null or r.ends_at > p_at)
    union all
    select r.rate_bps, 3, 0, r.starts_at from public.commission_rules r
      where r.scope = 'global' and r.starts_at <= p_at and (r.ends_at is null or r.ends_at > p_at)
  ) x order by prio, depth, starts_at desc limit 1;
$$;
grant execute on function public.resolve_commission_bps(uuid, uuid, timestamptz) to authenticated;

-- ---------------------------------------------------------------------------
-- Feature flags (section 24)
-- ---------------------------------------------------------------------------
create table public.feature_flags (
  key text primary key check (key ~ '^[a-z0-9_.]{2,60}$'),
  enabled boolean not null default false,
  description text not null,
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);
alter table public.feature_flags enable row level security;
create policy flags_read on public.feature_flags for select to anon, authenticated using (true);
create policy flags_admin on public.feature_flags for update to authenticated
  using (public.is_platform_staff(array['super_admin']::public.platform_role[]))
  with check (public.is_platform_staff(array['super_admin']::public.platform_role[]));
