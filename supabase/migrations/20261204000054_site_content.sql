-- M54: site content managed by TUNNEL (24.22 landing pages, 24.23 banners, 24.24 / Y12.6 marketplace promotions,
-- 5.19 landing pages per business type and per solution).
--   Banners: a placement (home top, home middle, a category page), text in he/ar/en, an internal link, a tone from the
--   brand palette, dates and order. Only active banners inside their dates are public.
--   Landing pages: /l/<slug>, kind solution / business type / promotion, text in three languages and blocks —
--   text, categories, businesses of chosen types, services from chosen categories, current deals. Draft until
--   published; a promotion can have dates. Only TUNNEL admins edit; every change is logged.

create table public.site_banners (
  id uuid primary key default gen_random_uuid(),
  placement text not null check (placement in ('home_top', 'home_mid', 'category')),
  category_id uuid references public.categories(id) on delete cascade,
  title jsonb not null check (jsonb_typeof(title) = 'object' and coalesce(title->>'he', '') <> ''),
  body jsonb not null default '{}' check (jsonb_typeof(body) = 'object'),
  cta jsonb not null default '{}' check (jsonb_typeof(cta) = 'object'),
  href text check (href is null or (href ~ '^/[A-Za-z0-9/_\-?=&%.]*$' and char_length(href) <= 200)),
  tone text not null default 'cassis' check (tone in ('cassis', 'blue', 'cream')),
  starts_on date, ends_on date,
  active boolean not null default false,
  sort int not null default 0,
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now(),
  check (placement <> 'category' or category_id is not null),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);

create table public.landing_pages (
  id uuid primary key default gen_random_uuid(),
  slug citext not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 60),
  kind text not null default 'solution' check (kind in ('solution', 'business_type', 'promotion')),
  status text not null default 'draft' check (status in ('draft', 'published')),
  title jsonb not null check (jsonb_typeof(title) = 'object' and coalesce(title->>'he', '') <> ''),
  intro jsonb not null default '{}' check (jsonb_typeof(intro) = 'object'),
  sections jsonb not null default '[]' check (jsonb_typeof(sections) = 'array' and jsonb_array_length(sections) <= 12),
  tone text not null default 'cassis' check (tone in ('cassis', 'blue', 'cream')),
  starts_on date, ends_on date,
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);

/** Blocks: text {he,ar,en} | categories [uuid] | businesses [business_type] | services [category uuid] | deals. */
create or replace function public.landing_sections_valid(p jsonb)
returns boolean language plpgsql immutable as $$
declare s jsonb;
begin
  for s in select * from jsonb_array_elements(p) loop
    if jsonb_typeof(s) <> 'object' or s->>'type' not in ('text', 'categories', 'businesses', 'services', 'deals') then return false; end if;
    if s->>'type' = 'text' and (jsonb_typeof(s->'body') <> 'object' or coalesce(s->'body'->>'he', '') = ''
       or char_length(coalesce(s->'body'->>'he', '') || coalesce(s->'body'->>'ar', '') || coalesce(s->'body'->>'en', '')) > 6000) then return false; end if;
    if s->>'type' in ('categories', 'businesses', 'services') and (jsonb_typeof(s->'items') <> 'array' or jsonb_array_length(s->'items') not between 1 and 24) then return false; end if;
  end loop;
  return true;
end; $$;
alter table public.landing_pages add constraint landing_sections_ok check (public.landing_sections_valid(sections));

create or replace function public.site_content_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if current_setting('tunnel.internal', true) is distinct from 'on' and not public.is_platform_staff(array['admin']::public.platform_role[]) then
    raise exception 'forbidden';
  end if;
  if tg_op <> 'DELETE' then new.updated_by := auth.uid(); new.updated_at := now(); end if;
  insert into public.audit_logs(actor_id, action, entity, entity_id, data)
  values (auth.uid(), 'content.' || lower(tg_op), tg_table_name, coalesce(new.id, old.id)::text,
          case when tg_op = 'DELETE' then '{}'::jsonb else jsonb_build_object('title', new.title->>'he') end);
  return coalesce(new, old);
end; $$;
create trigger site_banners_guard before insert or update or delete on public.site_banners for each row execute function public.site_content_guard();
create trigger landing_pages_guard before insert or update or delete on public.landing_pages for each row execute function public.site_content_guard();

alter table public.site_banners enable row level security;
alter table public.landing_pages enable row level security;
create policy banners_public on public.site_banners for select to anon, authenticated using (
  active and (starts_on is null or starts_on <= current_date) and (ends_on is null or ends_on >= current_date));
create policy banners_staff on public.site_banners for all to authenticated
  using (public.is_platform_staff(array['admin']::public.platform_role[])) with check (public.is_platform_staff(array['admin']::public.platform_role[]));
create policy landing_public on public.landing_pages for select to anon, authenticated using (
  status = 'published' and (starts_on is null or starts_on <= current_date) and (ends_on is null or ends_on >= current_date));
create policy landing_staff on public.landing_pages for all to authenticated
  using (public.is_platform_staff(array['admin']::public.platform_role[])) with check (public.is_platform_staff(array['admin']::public.platform_role[]));
grant select on public.site_banners, public.landing_pages to anon, authenticated;
grant insert, update, delete on public.site_banners, public.landing_pages to authenticated;

/** Public businesses of given types (approved and live), newest first — for landing pages. */
create or replace function public.landing_businesses(p_types text[], p_limit int default 8)
returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(id), '{}') from (
    select o.id from public.organizations o
     where public.is_public_vendor(o.id) and o.business_types::text[] && coalesce(p_types, '{}')
     order by o.created_at desc limit least(greatest(coalesce(p_limit, 8), 1), 24)) x;
$$;

revoke execute on function public.site_content_guard() from public, anon, authenticated;
grant execute on function public.landing_businesses(text[], int), public.landing_sections_valid(jsonb) to anon, authenticated;
