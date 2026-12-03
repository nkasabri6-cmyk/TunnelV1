-- M30: Store Manager — a professional page per business: logo, cover, gallery, videos, contact and hours,
-- internal collections, featured items and ordering, section layout; bundles (packages) built from the business's
-- own products; daily store view counts (no personal data) for the performance center; a store quality score.

alter table public.vendor_pages
  add column if not exists gallery text[] not null default '{}',
  add column if not exists videos jsonb not null default '[]',
  add column if not exists phone text,
  add column if not exists whatsapp text,
  add column if not exists city text,
  add column if not exists address text,
  add column if not exists hours jsonb not null default '{}',
  add column if not exists featured uuid[] not null default '{}',
  add column if not exists sections text[] not null default array['featured', 'collections', 'products', 'packages', 'gallery', 'videos', 'portfolio', 'reviews', 'about'],
  add column if not exists accent text;

alter table public.vendor_pages
  add constraint vendor_pages_gallery_max check (cardinality(gallery) <= 24),
  add constraint vendor_pages_featured_max check (cardinality(featured) <= 12),
  add constraint vendor_pages_videos_max check (jsonb_typeof(videos) = 'array' and jsonb_array_length(videos) <= 8),
  add constraint vendor_pages_phone check (phone is null or phone ~ '^\+?[0-9 ()-]{7,20}$'),
  add constraint vendor_pages_whatsapp check (whatsapp is null or whatsapp ~ '^\+?[0-9]{9,15}$'),
  add constraint vendor_pages_city check (city is null or char_length(city) <= 60),
  add constraint vendor_pages_address check (address is null or char_length(address) <= 160),
  add constraint vendor_pages_accent check (accent is null or accent ~ '^#[0-9a-fA-F]{6}$'),
  add constraint vendor_pages_sections check (sections <@ array['featured', 'collections', 'products', 'packages', 'gallery', 'videos', 'portfolio', 'reviews', 'about']);

/** Store content can only point at the business's own images and products, and at YouTube/Vimeo videos. */
create or replace function public.vendor_pages_guard()
returns trigger language plpgsql set search_path = public as $$
declare v jsonb; p text;
begin
  foreach p in array new.gallery loop
    if split_part(p, '/', 1) <> new.org_id::text and p !~ '^/demo-assets/' then raise exception 'gallery image must belong to the store'; end if;
  end loop;
  for p in select x from unnest(array[new.logo_path, new.cover_path]) x where x is not null and x !~ '^/demo-assets/' loop
    if split_part(p, '/', 1) <> new.org_id::text then raise exception 'image must belong to the store'; end if;
  end loop;
  for v in select * from jsonb_array_elements(new.videos) loop
    if jsonb_typeof(v) <> 'object' or coalesce(v->>'url', '') !~ '^https://(www\.)?(youtube\.com/watch\?v=[A-Za-z0-9_-]{6,20}|youtu\.be/[A-Za-z0-9_-]{6,20}|vimeo\.com/[0-9]{5,12})$'
       or char_length(coalesce(v->>'title', '')) > 80 then
      raise exception 'videos must be YouTube or Vimeo links';
    end if;
  end loop;
  if exists (select 1 from unnest(new.featured) f where not exists (select 1 from public.offerings o where o.id = f and o.org_id = new.org_id)) then
    raise exception 'featured items must be the store''s own';
  end if;
  new.updated_at := now();
  return new;
end; $$;
create trigger vendor_pages_guard before insert or update on public.vendor_pages for each row execute function public.vendor_pages_guard();

-- ordering inside the store
alter table public.offerings add column if not exists sort int not null default 100;

-- ---------------------------------------------------------------------------
-- Internal collections ("Business cards", "Signs", "Winter specials" …)
-- ---------------------------------------------------------------------------
create table public.store_collections (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 60),
  translations jsonb not null default '{}',
  sort int not null default 100,
  created_at timestamptz not null default now()
);
create index store_collections_org on public.store_collections(org_id, sort);
create table public.store_collection_items (
  collection_id uuid not null references public.store_collections(id) on delete cascade,
  offering_id uuid not null references public.offerings(id) on delete cascade,
  sort int not null default 100,
  primary key (collection_id, offering_id)
);
alter table public.store_collections enable row level security;
alter table public.store_collection_items enable row level security;
create policy store_collections_read on public.store_collections for select to anon, authenticated using (true);
create policy store_collections_write on public.store_collections for all to authenticated
  using (public.has_org_permission(org_id, 'catalog.manage')) with check (public.has_org_permission(org_id, 'catalog.manage'));
create policy store_collection_items_read on public.store_collection_items for select to anon, authenticated using (true);
create policy store_collection_items_write on public.store_collection_items for all to authenticated
  using (exists (select 1 from public.store_collections c where c.id = collection_id and public.has_org_permission(c.org_id, 'catalog.manage')))
  with check (exists (select 1 from public.store_collections c join public.offerings o on o.id = offering_id and o.org_id = c.org_id
                       where c.id = collection_id and public.has_org_permission(c.org_id, 'catalog.manage')));

-- ---------------------------------------------------------------------------
-- Packages: a bundle of the store's own products at one price
-- ---------------------------------------------------------------------------
create table public.store_packages (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  title text not null check (char_length(title) between 2 and 80),
  description text check (description is null or char_length(description) <= 600),
  price int not null check (price > 0),                 -- agorot before VAT, like offerings
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 2 and 8),  -- [{offering_id, qty, note}]
  cover_path text,
  active boolean not null default true,
  starts_at date, ends_at date,
  sort int not null default 100,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at >= starts_at)
);
create index store_packages_org on public.store_packages(org_id, sort);
alter table public.store_packages enable row level security;
create policy store_packages_public on public.store_packages for select to anon, authenticated
  using (active and (starts_at is null or starts_at <= current_date) and (ends_at is null or ends_at >= current_date));
create policy store_packages_own on public.store_packages for select to authenticated using (public.has_org_permission(org_id, 'catalog.manage'));
create policy store_packages_write on public.store_packages for all to authenticated
  using (public.has_org_permission(org_id, 'catalog.manage')) with check (public.has_org_permission(org_id, 'catalog.manage'));

create or replace function public.store_packages_guard()
returns trigger language plpgsql set search_path = public as $$
declare it jsonb;
begin
  for it in select * from jsonb_array_elements(new.items) loop
    if not exists (select 1 from public.offerings o where o.id = (it->>'offering_id')::uuid and o.org_id = new.org_id) then
      raise exception 'package items must be the store''s own products';
    end if;
    if coalesce((it->>'qty')::int, 0) not between 1 and 100000 then raise exception 'bad quantity'; end if;
  end loop;
  if new.cover_path is not null and split_part(new.cover_path, '/', 1) <> new.org_id::text and new.cover_path !~ '^/demo-assets/' then
    raise exception 'image must belong to the store';
  end if;
  new.updated_at := now();
  return new;
end; $$;
create trigger store_packages_guard before insert or update on public.store_packages for each row execute function public.store_packages_guard();

/** Package with the list value of what's inside (sum of each product's "from" price × qty) — for "you save". */
create or replace function public.package_value(p_package uuid)
returns int language sql stable security definer set search_path = public as $$
  select coalesce(sum(coalesce(o.price_from, 0) * case when o.config->'pricing'->>'mode' = 'configurable' then 1 else (it->>'qty')::int end), 0)::int
    from public.store_packages p, jsonb_array_elements(p.items) it
    join public.offerings o on o.id = (it->>'offering_id')::uuid
   where p.id = p_package;
$$;
grant execute on function public.package_value(uuid) to anon, authenticated;

/** Ask for a package: opens a quote request to the business with the bundle spelled out (no checkout bypass). */
create or replace function public.request_package(p_package uuid, p_buyer_org uuid, p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare pk public.store_packages; v_id uuid; v_lines text;
begin
  select * into pk from public.store_packages where id = p_package and active;
  if pk.id is null then raise exception 'not available'; end if;
  if not (public.has_org_permission(p_buyer_org, 'orders.purchase') or exists (select 1 from public.memberships m where m.org_id = p_buyer_org and m.user_id = auth.uid())) then
    raise exception 'forbidden';
  end if;
  if p_buyer_org = pk.org_id then raise exception 'own store'; end if;
  select string_agg('• ' || o.title || ' × ' || (it->>'qty'), E'\n') into v_lines
    from jsonb_array_elements(pk.items) it join public.offerings o on o.id = (it->>'offering_id')::uuid;
  insert into public.quote_requests(buyer_org_id, buyer_user_id, category_id, target_vendor_id, title, brief, budget_max)
  values (p_buyer_org, auth.uid(),
          (select o.category_id from jsonb_array_elements(pk.items) it join public.offerings o on o.id = (it->>'offering_id')::uuid limit 1),
          pk.org_id, left(pk.title, 120),
          jsonb_build_object('package', pk.id, 'description', left(v_lines || coalesce(E'\n\n' || nullif(trim(p_note), ''), ''), 2000)),
          round(pk.price * 1.18)::int)
  returning id into v_id;
  perform public.log_audit(p_buyer_org, 'rfq.create', 'quote_request', v_id::text, jsonb_build_object('package', pk.id));
  return v_id;
end; $$;
revoke execute on function public.request_package(uuid, uuid, text) from public, anon;
grant execute on function public.request_package(uuid, uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Store views: one counter per store / product / day (no visitor data)
-- ---------------------------------------------------------------------------
create table public.store_views (
  org_id uuid not null references public.organizations(id) on delete cascade,
  offering_id uuid references public.offerings(id) on delete cascade,
  day date not null default current_date,
  views int not null default 0
);
create unique index store_views_key on public.store_views(org_id, coalesce(offering_id, '00000000-0000-0000-0000-000000000000'::uuid), day);
alter table public.store_views enable row level security;
create policy store_views_read on public.store_views for select to authenticated
  using (public.has_org_permission(org_id, 'catalog.manage') or public.has_org_permission(org_id, 'finance.view') or public.is_platform_staff(array['admin', 'support']::public.platform_role[]));

create or replace function public.track_store_view(p_org uuid, p_offering uuid default null)
returns void language sql security definer set search_path = public as $$
  insert into public.store_views(org_id, offering_id, day, views)
  select p_org, p_offering, current_date, 1
   where exists (select 1 from public.organizations where id = p_org and vendor_status = 'approved')
     and (p_offering is null or exists (select 1 from public.offerings where id = p_offering and org_id = p_org))
     and not exists (select 1 from public.memberships where org_id = p_org and user_id = auth.uid())   -- the team's own visits don't count
  on conflict (org_id, coalesce(offering_id, '00000000-0000-0000-0000-000000000000'::uuid), day) do update set views = store_views.views + 1;
$$;
revoke execute on function public.track_store_view(uuid, uuid) from public;
grant execute on function public.track_store_view(uuid, uuid) to anon, authenticated;

/** Store quality: what a customer needs to trust and buy. Score 0–100 plus the missing items, for the business and for TUNNEL. */
create or replace function public.store_quality(p_org uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  with v as (select * from public.vendor_pages where org_id = p_org),
  o as (select count(*) filter (where status = 'published') as published,
               count(*) filter (where status = 'published' and cover_path is not null) as with_image,
               count(*) filter (where status = 'published' and char_length(coalesce(description, '')) >= 80) as described
          from public.offerings where org_id = p_org),
  r as (select count(*) as n, avg(rating) as avg from public.reviews where vendor_org_id = p_org and not hidden),
  checks as (
    select 'logo' k, (select logo_path is not null from v) ok, 10 w union all
    select 'cover', (select cover_path is not null from v), 10 union all
    select 'about', (select char_length(coalesce(about, '')) >= 120 from v), 10 union all
    select 'contact', (select phone is not null or whatsapp is not null from v), 10 union all
    select 'area', (select city is not null or cardinality(coalesce(service_areas, '{}')) > 0 from v), 5 union all
    select 'products', (select published >= 3 from o), 15 union all
    select 'images', (select published > 0 and with_image = published from o), 15 union all
    select 'descriptions', (select published > 0 and described * 2 >= published from o), 10 union all
    select 'gallery', (select cardinality(gallery) >= 3 from v), 10 union all
    select 'reviews', (select n >= 1 from r), 5)
  select jsonb_build_object(
    'score', coalesce(sum(w) filter (where coalesce(ok, false)), 0),
    'missing', coalesce(jsonb_agg(k order by w desc) filter (where not coalesce(ok, false)), '[]'::jsonb),
    'rating', (select round(avg::numeric, 1) from r), 'reviews', (select n from r))
  from checks;
$$;
revoke execute on function public.store_quality(uuid) from public, anon;
grant execute on function public.store_quality(uuid) to authenticated;

/** How many customers saved this business as a favourite (a number only — no names). */
create or replace function public.store_favorites_count(p_org uuid)
returns int language sql stable security definer set search_path = public as $$
  select case when public.has_org_permission(p_org, 'catalog.manage') or public.has_org_permission(p_org, 'vendor.manage')
              then (select count(*)::int from public.favorites where org_id = p_org) else null end;
$$;
revoke execute on function public.store_favorites_count(uuid) from public, anon;
grant execute on function public.store_favorites_count(uuid) to authenticated;

-- a store shows its products in the order the business chose
create or replace function public.public_listings(p_category uuid default null, p_vendor uuid default null, p_limit int default 60)
returns table(id uuid, slug citext, title text, summary text, translations jsonb, content_locale public.app_locale, kind public.offering_kind,
              price_from int, pricing_mode text, lead_time_days int, cover_path text, category_id uuid,
              vendor_id uuid, vendor_slug citext, vendor_name text, vat_exempt boolean)
language sql stable security definer set search_path = public as $$
  select f.id, f.slug, f.title, f.summary, f.translations, f.content_locale, f.kind, f.price_from, f.config->'pricing'->>'mode',
         f.lead_time_days, f.cover_path, f.category_id, o.id, o.slug, o.name, o.vat_exempt
  from public.offerings f join public.organizations o on o.id = f.org_id
  where f.status = 'published' and o.vendor_status = 'approved' and o.status = 'active'
    and (p_vendor is null or f.org_id = p_vendor)
    and (p_category is null or f.category_id = p_category
         or f.category_id in (select c.id from public.categories c where c.parent_id = p_category))
  order by case when p_vendor is not null then f.sort end, f.published_at desc
  limit least(greatest(p_limit, 1), 200);
$$;

-- the business creates its own page row the first time it saves (until now only updates were allowed)
create policy vendor_pages_insert on public.vendor_pages for insert to authenticated with check (public.has_org_permission(org_id, 'vendor.manage'));
