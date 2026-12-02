-- Customer home (Addendum 3 §X3): favorites and one feed function built only from real data
-- (approved vendors, published offerings, real reviews, real completed orders). No invented popularity.

create table public.favorites (
  user_id uuid not null references public.profiles(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, org_id)
);
alter table public.favorites enable row level security;
create policy favorites_own on public.favorites for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_public_vendor(org_id));

-- Public vendor card: name, types, tagline, areas, real rating, newest published portfolio image as cover.
create or replace function public.vendor_cards(p_ids uuid[])
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(c order by ord), '[]'::jsonb) from (
    select x.ord, jsonb_build_object(
      'id', o.id, 'slug', o.slug, 'name', o.name, 'types', o.business_types, 'tagline', vp.tagline, 'areas', vp.service_areas,
      'rating', (select round(avg(r.rating)::numeric, 1) from public.reviews r where r.vendor_org_id = o.id and not r.hidden),
      'reviews', (select count(*) from public.reviews r where r.vendor_org_id = o.id and not r.hidden),
      'cover', (select p.images[1] from public.portfolio_items p where p.org_id = o.id and p.published order by p.sort, p.created_at desc limit 1),
      'offerings', (select count(*) from public.offerings f where f.org_id = o.id and f.status = 'published')) c
    from unnest(p_ids) with ordinality x(id, ord)
    join public.organizations o on o.id = x.id and o.vendor_status = 'approved' and o.status = 'active'
    left join public.vendor_pages vp on vp.org_id = o.id
  ) s;
$$;

create or replace function public.offering_cards(p_ids uuid[])
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(c order by ord), '[]'::jsonb) from (
    select x.ord, jsonb_build_object(
      'id', f.id, 'slug', f.slug, 'title', f.title, 'translations', f.translations, 'content_locale', f.content_locale, 'kind', f.kind, 'price_from', f.price_from,
      'mode', f.config->'pricing'->>'mode', 'lead', f.lead_time_days, 'cover', f.cover_path, 'category_id', f.category_id,
      'vendor_slug', o.slug, 'vendor_name', o.name, 'vat_exempt', o.vat_exempt) c
    from unnest(p_ids) with ordinality x(id, ord)
    join public.offerings f on f.id = x.id and f.status = 'published'
    join public.organizations o on o.id = f.org_id and o.vendor_status = 'approved' and o.status = 'active'
  ) s;
$$;

-- p_areas: service-area labels that count as "near" for the visitor's chosen region (nationwide always counts).
create or replace function public.home_feed(p_areas text[] default '{}')
returns jsonb language sql stable security definer set search_path = public as $$
  with v as (
    select o.id, vp.service_areas, a.reviewed_at,
      (select avg(r.rating) from public.reviews r where r.vendor_org_id = o.id and not r.hidden) avg_rating,
      (select count(*) from public.reviews r where r.vendor_org_id = o.id and not r.hidden) n_reviews
    from public.organizations o
    left join public.vendor_pages vp on vp.org_id = o.id
    left join lateral (select max(reviewed_at) reviewed_at from public.vendor_applications va where va.org_id = o.id and va.status = 'approved') a on true
    where o.vendor_status = 'approved' and o.status = 'active'
  )
  select jsonb_build_object(
    'near', case when cardinality(p_areas) = 0 then '[]'::jsonb else public.vendor_cards(array(
      select id from v where service_areas && p_areas
      order by avg_rating desc nulls last, n_reviews desc, reviewed_at desc nulls last limit 12)) end,
    'nationwide', public.vendor_cards(array(
      select id from v where 'ארצי' = any(service_areas) order by avg_rating desc nulls last, reviewed_at desc nulls last limit 12)),
    'top_rated', public.vendor_cards(array(
      select id from v where n_reviews > 0 and avg_rating >= 4 order by avg_rating desc, n_reviews desc limit 12)),
    'new_vendors', public.vendor_cards(array(
      select id from v where reviewed_at is not null order by reviewed_at desc limit 12)),
    'popular', public.offering_cards(array(
      select i.offering_id from public.order_items i join public.orders o on o.id = i.order_id
      where o.status in ('delivered', 'completed') and i.offering_id is not null
      group by i.offering_id order by count(*) desc, max(o.created_at) desc limit 12)),
    'digital', public.offering_cards(array(
      select f.id from public.offerings f join v on v.id = f.org_id
      where f.status = 'published' and coalesce((f.fulfillment->>'digital')::boolean, false)
      order by f.published_at desc nulls last, f.created_at desc limit 12)),
    'work', coalesce((select jsonb_agg(w) from (
      select jsonb_build_object('id', p.id, 'title', p.title, 'image', p.images[1], 'vendor_slug', o.slug, 'vendor_name', o.name) w
      from public.portfolio_items p join public.organizations o on o.id = p.org_id
      where p.published and o.vendor_status = 'approved' and o.status = 'active'
      order by p.created_at desc limit 12) x), '[]'::jsonb)
  );
$$;

revoke execute on function public.vendor_cards(uuid[]) from public;
revoke execute on function public.offering_cards(uuid[]) from public;
revoke execute on function public.home_feed(text[]) from public;
grant execute on function public.vendor_cards(uuid[]) to anon, authenticated;
grant execute on function public.offering_cards(uuid[]) to anon, authenticated;
grant execute on function public.home_feed(text[]) to anon, authenticated;
