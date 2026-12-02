-- Cards carry the business logo/cover and the product's top category (for the category illustration fallback).
create or replace function public.vendor_cards(p_ids uuid[])
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(c order by ord), '[]'::jsonb) from (
    select x.ord, jsonb_build_object(
      'id', o.id, 'slug', o.slug, 'name', o.name, 'types', o.business_types, 'tagline', vp.tagline, 'areas', vp.service_areas,
      'rating', (select round(avg(r.rating)::numeric, 1) from public.reviews r where r.vendor_org_id = o.id and not r.hidden),
      'reviews', (select count(*) from public.reviews r where r.vendor_org_id = o.id and not r.hidden),
      'logo', vp.logo_path,
      'cover', coalesce(vp.cover_path, (select p.images[1] from public.portfolio_items p where p.org_id = o.id and p.published order by p.sort, p.created_at desc limit 1)),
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
      'vendor_slug', o.slug, 'vendor_name', o.name, 'vat_exempt', o.vat_exempt, 'vendor_logo', vp.logo_path,
      'top_slug', (select coalesce(pc.slug, c.slug) from public.categories c left join public.categories pc on pc.id = c.parent_id where c.id = f.category_id)) c
    from unnest(p_ids) with ordinality x(id, ord)
    join public.offerings f on f.id = x.id and f.status = 'published'
    join public.organizations o on o.id = f.org_id and o.vendor_status = 'approved' and o.status = 'active'
    left join public.vendor_pages vp on vp.org_id = o.id
  ) s;
$$;

