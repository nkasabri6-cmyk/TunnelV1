-- M33: Store Manager completion.
--  • Bundles straight to the cart: a store bundle goes into the cart as its items (fixed quantities, default options,
--    one shared brief). At checkout a complete, unchanged bundle is charged at its bundle price and the order keeps
--    the bundle. Deals and bundles never stack: the larger saving wins.
--  • Business availability (open / busy / away until) and written business policies on the store page.
--  • Store analytics for the business: new vs returning customers, views → orders conversion.
--  • Super Admin store quality center: every live store with its quality score and what is missing.

alter table public.cart_items add column if not exists package_id uuid references public.store_packages(id) on delete set null;
alter table public.orders add column if not exists package_id uuid references public.store_packages(id) on delete set null;

alter table public.vendor_pages
  add column if not exists availability text not null default 'open' check (availability in ('open', 'busy', 'away')),
  add column if not exists away_until date,
  add column if not exists policies jsonb not null default '{}'
    check (jsonb_typeof(policies) = 'object' and char_length(policies::text) <= 8000);

/** The selection a bundle line is sold with: the offering's default options at the bundle quantity. */
create or replace function public.package_selection(p_offering uuid, p_qty int)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_strip_nulls(public.default_selection(o.config) || jsonb_build_object('quantity', p_qty)) from public.offerings o where o.id = p_offering;
$$;

/** Saving of the best complete, unchanged bundle in a vendor's items (items carry offering_id, total, package_id, selection). */
create or replace function public.package_discount(p_vendor uuid, p_items jsonb)
returns table(package_id uuid, discount int, title text) language sql stable security definer set search_path = public as $$
  with it as (
    select (i->>'package_id')::uuid pid, (i->>'offering_id')::uuid oid, (i->>'total')::int total, (i->'selection') - 'date' sel
      from jsonb_array_elements(coalesce(p_items, '[]')) i where coalesce(i->>'package_id', '') <> ''),
  pk as (
    select p.id, p.title, p.price, p.items from public.store_packages p
     where p.org_id = p_vendor and p.active and p.id in (select pid from it)),
  full_ as (
    select pk.id, pk.title, pk.price,
           (select sum(it.total) from it where it.pid = pk.id) as sum_total,
           (select count(*) from it where it.pid = pk.id) as n_cart,
           (select count(*) from jsonb_array_elements(pk.items) x
             where exists (select 1 from it where it.pid = pk.id and it.oid = (x->>'offering_id')::uuid
                                 and it.sel = public.package_selection((x->>'offering_id')::uuid, (x->>'qty')::int))) as n_match,
           jsonb_array_length(pk.items) as n_pkg
      from pk)
  select id, (sum_total - price)::int, title from full_
   where n_match = n_pkg and n_cart = n_pkg and sum_total > price
   order by sum_total - price desc limit 1;
$$;

/** Best single saving for a vendor's cart: a deal/coupon or a bundle, never both. */
create or replace function public.best_discount(p_vendor uuid, p_items jsonb, p_code text default null)
returns table(promotion_id uuid, discount int, title text, package_id uuid) language sql stable security definer set search_path = public as $$
  select * from (
    select b.promotion_id, b.discount, b.title, null::uuid from public.best_promotion(p_vendor, p_items, p_code) b
    union all
    select null::uuid, d.discount, d.title, d.package_id from public.package_discount(p_vendor, p_items) d
  ) x where x.discount > 0 order by x.discount desc limit 1;
$$;

create or replace function public.cart_discounts()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('vendor', v.org_id, 'promotion', b.promotion_id, 'discount', b.discount, 'title', b.title,
                                               'code', cc.code, 'package', b.package_id)), '[]'::jsonb)
  from (select f.org_id, jsonb_agg(jsonb_build_object('offering_id', c.offering_id, 'package_id', c.package_id, 'selection', c.selection,
               'total', coalesce((public.price_offering(c.offering_id, c.selection)->>'total')::int, 0))) items
        from public.cart_items c join public.offerings f on f.id = c.offering_id where c.user_id = auth.uid() group by f.org_id) v
  left join public.cart_coupons cc on cc.user_id = auth.uid() and cc.vendor_org_id = v.org_id
  cross join lateral public.best_discount(v.org_id, v.items, cc.code) b;
$$;

/** Questions a bundle's buyer answers once: every item's brief fields, de-duplicated by key. */
create or replace function public.package_brief_fields(p_package uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(d.f order by d.ord), '[]'::jsonb) from (
    select distinct on (s.f->>'key') s.f, s.ord from (
      select f, row_number() over () as ord
        from public.store_packages p
        cross join lateral jsonb_array_elements(p.items) x
        join public.offerings o on o.id = (x->>'offering_id')::uuid
        cross join lateral jsonb_array_elements(coalesce(public.brief_for_category(o.category_id)->'fields', '[]') || coalesce(o.brief_fields, '[]')) f
       where p.id = p_package and p.active) s
    order by s.f->>'key', s.ord) d;
$$;

/**
 * Put a bundle in the cart: one line per item at the bundle quantity with default options, and one brief for all
 * of them (validated against every item's questions). Replaces the same bundle if it is already in the cart.
 */
create or replace function public.add_package_to_cart(p_package uuid, p_brief jsonb default '{}')
returns int language plpgsql security definer set search_path = public as $$
declare pk public.store_packages; x jsonb; o record; sel jsonb; r jsonb; v_err text[]; n int := 0;
begin
  if auth.uid() is null then raise exception 'auth required'; end if;
  select * into pk from public.store_packages where id = p_package and active;
  if pk.id is null or not public.is_public_vendor(pk.org_id) then raise exception 'not available'; end if;
  if exists (select 1 from public.memberships m where m.org_id = pk.org_id and m.user_id = auth.uid()) then raise exception 'own store'; end if;
  if jsonb_typeof(coalesce(p_brief, '{}')) <> 'object' or char_length(coalesce(p_brief, '{}')::text) > 8000 then raise exception 'invalid brief'; end if;
  delete from public.cart_items where user_id = auth.uid() and package_id = pk.id;
  for x in select * from jsonb_array_elements(pk.items) loop
    select f.id, f.title, f.status, f.category_id, f.brief_fields, f.org_id into o from public.offerings f where f.id = (x->>'offering_id')::uuid;
    if o.id is null or o.status <> 'published' or o.org_id <> pk.org_id then raise exception 'item no longer available'; end if;
    if coalesce((public.offering_booking(o.id)->>'enabled')::boolean, false) then raise exception 'booking item in bundle'; end if;
    sel := public.package_selection(o.id, (x->>'qty')::int);
    r := public.price_offering(o.id, sel);
    if not (r->>'ok')::boolean then raise exception 'price unavailable for %', o.title; end if;
    v_err := public.validate_brief(coalesce(public.brief_for_category(o.category_id)->'fields', '[]') || coalesce(o.brief_fields, '[]'), coalesce(p_brief, '{}'));
    if cardinality(v_err) > 0 then raise exception 'brief incomplete: %', v_err; end if;
    insert into public.cart_items(user_id, offering_id, selection, brief, package_id) values (auth.uid(), o.id, sel, coalesce(p_brief, '{}'), pk.id);
    n := n + 1;
  end loop;
  return n;
end; $$;

/** Business: who buys — new vs returning customers, and views → orders, over a period. Real data only. */
create or replace function public.store_customer_stats(p_org uuid, p_days int default 30)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_from timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 365))); res jsonb;
begin
  if not (public.has_org_permission(p_org, 'orders.view') or public.has_org_permission(p_org, 'vendor.manage')) then raise exception 'forbidden'; end if;
  with o as (select buyer_org_id, created_at from public.orders where vendor_org_id = p_org and status not in ('declined', 'cancelled')),
  period as (select distinct buyer_org_id from o where created_at >= v_from),
  first_ as (select buyer_org_id, min(created_at) f from o group by buyer_org_id)
  select jsonb_build_object(
    'days', p_days,
    'orders', (select count(*) from o where created_at >= v_from),
    'customers', (select count(*) from period),
    'new', (select count(*) from period p join first_ f using (buyer_org_id) where f.f >= v_from),
    'returning', (select count(*) from period p join first_ f using (buyer_org_id) where f.f < v_from),
    'repeat_all_time', (select count(*) from (select buyer_org_id from o group by 1 having count(*) > 1) x),
    'views', (select coalesce(sum(views), 0) from public.store_views where org_id = p_org and offering_id is null and day >= v_from::date),
    'product_views', (select coalesce(sum(views), 0) from public.store_views where org_id = p_org and offering_id is not null and day >= v_from::date)
  ) into res;
  return res || jsonb_build_object('conversion', case when (res->>'views')::int > 0
    then round((res->>'orders')::numeric * 100 / (res->>'views')::int, 1) end);
end; $$;

/** Super Admin: every live store with its quality score and what is missing, weakest first. */
create or replace function public.admin_store_quality()
returns table(org_id uuid, name text, slug text, score int, missing jsonb, published int, availability text, updated_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_platform_staff() then raise exception 'forbidden'; end if;
  return query
    select g.id, g.name::text, g.slug::text, (q->>'score')::int, q->'missing',
           (select count(*)::int from public.offerings f where f.org_id = g.id and f.status = 'published'),
           coalesce(v.availability, 'open'), v.updated_at::timestamptz
      from public.organizations g
      left join public.vendor_pages v on v.org_id = g.id
      cross join lateral public.store_quality(g.id) q
     where g.vendor_status = 'approved' and g.status = 'active'
     order by (q->>'score')::int, g.name;
end; $$;

-- checkout: bundle price for a complete bundle (otherwise unchanged from M23)
create or replace function public.place_order(p_buyer_org uuid, p_cart_item_ids uuid[], p_fulfillment text, p_address jsonb, p_note text)
 RETURNS uuid[]
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
declare
  ci record; r jsonb; v_vendor uuid; v_orders uuid[] := '{}'; v_order uuid; v_sub int; v_ship int; v_exempt boolean; v_bps int;
  v_comm numeric; v_lead int; v_cat uuid; v_brief jsonb; v_err text[];
  v_items jsonb; v_code text; v_promo uuid; v_disc int; v_day date; v_pkg uuid;
begin
  if auth.uid() is null then raise exception 'auth required'; end if;
  if not public.has_org_permission(p_buyer_org, 'orders.purchase') then raise exception 'forbidden'; end if;
  if not exists (select 1 from public.feature_flags where key = 'marketplace.orders' and enabled) then raise exception 'ordering is not open'; end if;
  if p_fulfillment not in ('pickup', 'shipping', 'digital') then raise exception 'invalid fulfillment'; end if;
  if p_fulfillment = 'shipping' and (p_address is null or coalesce(p_address->>'city', '') = '' or coalesce(p_address->>'street', '') = '') then
    raise exception 'address required';
  end if;
  if coalesce(cardinality(p_cart_item_ids), 0) = 0 then raise exception 'cart is empty'; end if;

  for v_vendor in
    select distinct f.org_id from public.cart_items c join public.offerings f on f.id = c.offering_id
    where c.id = any(p_cart_item_ids) and c.user_id = auth.uid()
  loop
    if v_vendor = p_buyer_org then raise exception 'cannot order from your own workspace'; end if;
    if not public.is_public_vendor(v_vendor) then raise exception 'vendor unavailable'; end if;
    select vat_exempt into v_exempt from public.organizations where id = v_vendor;
    insert into public.orders(buyer_org_id, buyer_user_id, vendor_org_id, fulfillment, shipping_address, buyer_note,
                              subtotal, shipping, vat_exempt, vat, total, commission_bps, commission, lead_days)
    values (p_buyer_org, auth.uid(), v_vendor, p_fulfillment, case when p_fulfillment = 'shipping' then p_address end,
            nullif(trim(p_note), ''), 0, 0, v_exempt, 0, 0, 0, 0, 1)
    returning id into v_order;
    v_sub := 0; v_ship := 0; v_comm := 0; v_lead := 1; v_items := '[]'::jsonb; v_promo := null; v_disc := 0;
    for ci in
      select c.*, f.title, f.category_id, f.status, f.fulfillment ful, f.shipping_fee, f.brief_fields
      from public.cart_items c join public.offerings f on f.id = c.offering_id
      where c.id = any(p_cart_item_ids) and c.user_id = auth.uid() and f.org_id = v_vendor
      for update of c
    loop
      if ci.status <> 'published' then raise exception 'item no longer available: %', ci.title; end if;
      if not coalesce((ci.ful->>p_fulfillment)::boolean, false) then raise exception 'fulfillment not offered: %', ci.title; end if;
      r := public.price_offering(ci.offering_id, ci.selection);
      if not (r->>'ok')::boolean then raise exception 'price unavailable for %: %', ci.title, r->'errors'; end if;
      -- booking by date (M23): the day must still be free; lock the day so two checkouts cannot take the last slot
      if coalesce((public.offering_booking(ci.offering_id)->>'enabled')::boolean, false) then
        if coalesce(ci.selection->>'date', '') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'choose a date for %', ci.title; end if;
        v_day := (ci.selection->>'date')::date;
        perform pg_advisory_xact_lock(hashtextextended(ci.offering_id::text || ':' || v_day::text, 0));
        if not coalesce((public.offering_calendar(ci.offering_id, v_day, 1)->0->>'available')::boolean, false) then
          raise exception 'date unavailable: % on %', ci.title, v_day;
        end if;
      end if;
      v_brief := public.brief_for_category(ci.category_id);
      v_err := public.validate_brief((v_brief->'fields') || ci.brief_fields, ci.brief);
      if cardinality(v_err) > 0 then raise exception 'brief incomplete for %: %', ci.title, v_err; end if;
      insert into public.order_items(order_id, offering_id, category_id, title, selection, brief, price, price_lines, lead_days)
      values (v_order, ci.offering_id, ci.category_id, ci.title, ci.selection, ci.brief, (r->>'total')::int, r->'lines', (r->>'lead_days')::int);
      v_bps := coalesce(public.resolve_commission_bps(v_vendor, ci.category_id), 0);
      v_comm := v_comm + (r->>'total')::numeric * v_bps / 10000;
      v_sub := v_sub + (r->>'total')::int;
      v_items := v_items || jsonb_build_object('offering_id', ci.offering_id, 'total', (r->>'total')::int, 'package_id', ci.package_id, 'selection', ci.selection);
      v_lead := greatest(v_lead, (r->>'lead_days')::int);
      if p_fulfillment = 'shipping' then v_ship := greatest(v_ship, ci.shipping_fee); end if;
      delete from public.cart_items where id = ci.id;
    end loop;
    -- deals and coupons (M22): the best eligible promotion of this vendor; tax and commission on the discounted price
    select code into v_code from public.cart_coupons where user_id = auth.uid() and vendor_org_id = v_vendor;
    -- the better of: the vendor's best deal, or a complete store bundle bought at its bundle price (M33)
    select b.promotion_id, b.discount, b.package_id into v_promo, v_disc, v_pkg from public.best_discount(v_vendor, v_items, v_code) b;
    v_disc := coalesce(v_disc, 0);
    if v_disc > 0 and v_sub > 0 then
      v_comm := v_comm * (v_sub - v_disc) / v_sub;
      v_sub := v_sub - v_disc;
      if v_promo is not null then update public.promotions set uses = uses + 1 where id = v_promo; end if;
    end if;
    delete from public.cart_coupons where user_id = auth.uid() and vendor_org_id = v_vendor;
    update public.orders set
      subtotal = v_sub, shipping = v_ship, discount = v_disc, promotion_id = v_promo, package_id = v_pkg,
      vat = case when v_exempt then 0 else round((v_sub + v_ship) * 0.18) end,
      total = v_sub + v_ship + case when v_exempt then 0 else round((v_sub + v_ship) * 0.18) end,
      commission = round(v_comm),
      commission_bps = case when v_sub > 0 then round(v_comm * 10000 / v_sub) else 0 end,
      lead_days = v_lead
    where id = v_order;
    insert into public.order_events(order_id, actor_id, to_status) values (v_order, auth.uid(), 'pending_vendor');
    perform public.log_audit(p_buyer_org, 'order.place', 'order', v_order::text, '{}');
    v_orders := v_orders || v_order;
  end loop;
  if cardinality(v_orders) = 0 then raise exception 'cart is empty'; end if;
  return v_orders;
end; $fn$;
grant execute on function public.package_selection(uuid, int) to anon, authenticated;
revoke execute on function public.package_discount(uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.best_discount(uuid, jsonb, text) from public, anon, authenticated;
revoke execute on function public.cart_discounts() from public, anon;
grant execute on function public.cart_discounts() to authenticated;
revoke execute on function public.add_package_to_cart(uuid, jsonb) from public, anon;
grant execute on function public.add_package_to_cart(uuid, jsonb) to authenticated;
grant execute on function public.package_brief_fields(uuid) to anon, authenticated;
revoke execute on function public.store_customer_stats(uuid, int) from public, anon;
grant execute on function public.store_customer_stats(uuid, int) to authenticated;
revoke execute on function public.admin_store_quality() from public, anon;
grant execute on function public.admin_store_quality() to authenticated;
