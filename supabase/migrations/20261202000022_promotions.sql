-- Deals and coupons (Addendum 4 §6 "offers and packages", §13 Growth Center coupons).
-- A business creates a percentage or fixed-amount promotion for selected products or its whole store, optionally behind a coupon
-- code, with a minimum order, dates and a usage limit. At checkout the best eligible promotion is applied per vendor; VAT and
-- TUNNEL's commission are calculated on the discounted price; the order keeps the discount and the promotion.

create type public.promotion_kind as enum ('percent', 'amount');

create table public.promotions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  title text not null check (char_length(title) between 2 and 80),
  kind public.promotion_kind not null,
  value int not null check (value > 0),                       -- percent: 1–90; amount: agorot
  offering_ids uuid[],                                        -- null = the whole store
  code citext check (code is null or code ~ '^[A-Za-z0-9_-]{3,24}$'),
  min_subtotal int not null default 0 check (min_subtotal >= 0),
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  max_uses int check (max_uses is null or max_uses > 0),
  uses int not null default 0,
  active boolean not null default true,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  check (kind <> 'percent' or value between 1 and 90),
  check (ends_at is null or ends_at > starts_at)
);
create unique index promotions_code_uniq on public.promotions(org_id, code) where code is not null;
create index promotions_org_idx on public.promotions(org_id, active);

create or replace function public.promotions_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.offering_ids is not null and exists (select 1 from unnest(new.offering_ids) x
     where not exists (select 1 from public.offerings f where f.id = x and f.org_id = new.org_id)) then
    raise exception 'offering belongs to another business';
  end if;
  if cardinality(new.offering_ids) = 0 then new.offering_ids := null; end if;
  return new;
end; $$;
create trigger promotions_guard before insert or update on public.promotions for each row execute function public.promotions_guard();

alter table public.promotions enable row level security;
-- automatic deals (no code) of public businesses are public; coupon codes are never listed publicly
create policy promotions_public on public.promotions for select to anon, authenticated
  using (code is null and active and starts_at <= now() and (ends_at is null or ends_at > now()) and public.is_public_vendor(org_id));
create policy promotions_manage on public.promotions for all to authenticated
  using (public.has_org_permission(org_id, 'catalog.manage')) with check (public.has_org_permission(org_id, 'catalog.manage') and created_by = auth.uid());

alter table public.orders add column discount int not null default 0 check (discount >= 0);
alter table public.orders add column promotion_id uuid references public.promotions(id) on delete set null;

-- a shopper's coupon for one business, used at the next checkout with that business
create table public.cart_coupons (
  user_id uuid not null references public.profiles(id) on delete cascade,
  vendor_org_id uuid not null references public.organizations(id) on delete cascade,
  code citext not null,
  created_at timestamptz not null default now(),
  primary key (user_id, vendor_org_id)
);
alter table public.cart_coupons enable row level security;
create policy cart_coupons_own on public.cart_coupons for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- best eligible promotion for a vendor's items [{offering_id, total}] (+ optional coupon code)
create or replace function public.best_promotion(p_vendor uuid, p_items jsonb, p_code text default null)
returns table(promotion_id uuid, discount int, title text) language sql stable security definer set search_path = public as $$
  select p.id, least(e.elig, case p.kind when 'percent' then round(e.elig * p.value / 100.0)::int else p.value end) as d, p.title
  from public.promotions p
  cross join lateral (select coalesce(sum((i->>'total')::int), 0) as elig from jsonb_array_elements(coalesce(p_items, '[]')) i
                      where p.offering_ids is null or (i->>'offering_id')::uuid = any(p.offering_ids)) e
  where p.org_id = p_vendor and p.active and p.starts_at <= now() and (p.ends_at is null or p.ends_at > now())
    and (p.code is null or (p_code is not null and p.code = trim(p_code)::citext))
    and (p.max_uses is null or p.uses < p.max_uses)
    and (select coalesce(sum((i->>'total')::int), 0) from jsonb_array_elements(coalesce(p_items, '[]')) i) >= p.min_subtotal
    and e.elig > 0
  order by d desc, p.created_at limit 1;
$$;

-- remember a coupon for a business (valid code of an active promotion), or clear it with null
create or replace function public.apply_coupon(p_vendor uuid, p_code text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'auth required'; end if;
  if p_code is null or trim(p_code) = '' then delete from public.cart_coupons where user_id = auth.uid() and vendor_org_id = p_vendor; return true; end if;
  if not exists (select 1 from public.promotions p where p.org_id = p_vendor and p.code = trim(p_code)::citext and p.active
                 and p.starts_at <= now() and (p.ends_at is null or p.ends_at > now()) and (p.max_uses is null or p.uses < p.max_uses)) then
    raise exception 'invalid coupon';
  end if;
  insert into public.cart_coupons(user_id, vendor_org_id, code) values (auth.uid(), p_vendor, trim(p_code))
  on conflict (user_id, vendor_org_id) do update set code = excluded.code, created_at = now();
  return true;
end; $$;

-- what the shopper's cart would get, per business (for the cart page)
create or replace function public.cart_discounts()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('vendor', v.org_id, 'promotion', b.promotion_id, 'discount', b.discount, 'title', b.title, 'code', cc.code)), '[]'::jsonb)
  from (select f.org_id, jsonb_agg(jsonb_build_object('offering_id', c.offering_id,
               'total', coalesce((public.price_offering(c.offering_id, c.selection)->>'total')::int, 0))) items
        from public.cart_items c join public.offerings f on f.id = c.offering_id where c.user_id = auth.uid() group by f.org_id) v
  left join public.cart_coupons cc on cc.user_id = auth.uid() and cc.vendor_org_id = v.org_id
  cross join lateral public.best_promotion(v.org_id, v.items, cc.code) b;
$$;

create or replace function public.place_order(p_buyer_org uuid, p_cart_item_ids uuid[], p_fulfillment text, p_address jsonb, p_note text)
 RETURNS uuid[]
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
declare
  ci record; r jsonb; v_vendor uuid; v_orders uuid[] := '{}'; v_order uuid; v_sub int; v_ship int; v_exempt boolean; v_bps int;
  v_comm numeric; v_lead int; v_cat uuid; v_brief jsonb; v_err text[];
  v_items jsonb; v_code text; v_promo uuid; v_disc int;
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
      v_brief := public.brief_for_category(ci.category_id);
      v_err := public.validate_brief((v_brief->'fields') || ci.brief_fields, ci.brief);
      if cardinality(v_err) > 0 then raise exception 'brief incomplete for %: %', ci.title, v_err; end if;
      insert into public.order_items(order_id, offering_id, category_id, title, selection, brief, price, price_lines, lead_days)
      values (v_order, ci.offering_id, ci.category_id, ci.title, ci.selection, ci.brief, (r->>'total')::int, r->'lines', (r->>'lead_days')::int);
      v_bps := coalesce(public.resolve_commission_bps(v_vendor, ci.category_id), 0);
      v_comm := v_comm + (r->>'total')::numeric * v_bps / 10000;
      v_sub := v_sub + (r->>'total')::int;
      v_items := v_items || jsonb_build_object('offering_id', ci.offering_id, 'total', (r->>'total')::int);
      v_lead := greatest(v_lead, (r->>'lead_days')::int);
      if p_fulfillment = 'shipping' then v_ship := greatest(v_ship, ci.shipping_fee); end if;
      delete from public.cart_items where id = ci.id;
    end loop;
    -- deals and coupons (M22): the best eligible promotion of this vendor; tax and commission on the discounted price
    select code into v_code from public.cart_coupons where user_id = auth.uid() and vendor_org_id = v_vendor;
    select b.promotion_id, b.discount into v_promo, v_disc from public.best_promotion(v_vendor, v_items, v_code) b;
    v_disc := coalesce(v_disc, 0);
    if v_disc > 0 and v_sub > 0 then
      v_comm := v_comm * (v_sub - v_disc) / v_sub;
      v_sub := v_sub - v_disc;
      update public.promotions set uses = uses + 1 where id = v_promo;
    end if;
    delete from public.cart_coupons where user_id = auth.uid() and vendor_org_id = v_vendor;
    update public.orders set
      subtotal = v_sub, shipping = v_ship, discount = v_disc, promotion_id = v_promo,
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

revoke execute on function public.best_promotion(uuid, jsonb, text) from public, anon;
revoke execute on function public.apply_coupon(uuid, text) from public, anon;
revoke execute on function public.cart_discounts() from public, anon;
grant execute on function public.best_promotion(uuid, jsonb, text) to authenticated;
grant execute on function public.apply_coupon(uuid, text) to authenticated;
grant execute on function public.cart_discounts() to authenticated;
