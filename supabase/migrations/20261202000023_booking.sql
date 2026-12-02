-- Booking by date (Addendum 4 §6 "order services by availability and date", §7 photography: package, date and availability;
-- §16 outdoor: availability and no double bookings). A product can take bookings per day (capacity), with notice, a horizon and
-- working weekdays; the business blocks days off. The calendar is computed from real orders; checkout locks the day.

create table public.booking_blocks (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  offering_id uuid references public.offerings(id) on delete cascade,      -- null = the whole business
  day date not null,
  note text check (note is null or char_length(note) <= 200),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create index booking_blocks_idx on public.booking_blocks(org_id, day);
alter table public.booking_blocks enable row level security;
create policy booking_blocks_manage on public.booking_blocks for all to authenticated
  using (public.has_org_permission(org_id, 'catalog.manage')) with check (public.has_org_permission(org_id, 'catalog.manage') and created_by = auth.uid());

create or replace function public.booking_blocks_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.offering_id is not null and not exists (select 1 from public.offerings f where f.id = new.offering_id and f.org_id = new.org_id) then
    raise exception 'offering belongs to another business';
  end if;
  return new;
end; $$;
create trigger booking_blocks_guard before insert or update on public.booking_blocks for each row execute function public.booking_blocks_guard();

-- booking settings of a product (null when it is not booked by date)
create or replace function public.offering_booking(p_offering uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when coalesce((config->'booking'->>'enabled')::boolean, false) then config->'booking' end from public.offerings where id = p_offering;
$$;

-- availability per day: [{day, available, left}], at most 120 days; only for published products of public businesses (or members)
create or replace function public.offering_calendar(p_offering uuid, p_from date, p_days int)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare f public.offerings; b jsonb; cap int; notice int; horizon int; wd int[]; out jsonb := '[]'::jsonb; d date; booked int; blocked boolean;
begin
  select * into f from public.offerings where id = p_offering;
  if f.id is null or not (f.status = 'published' and public.is_public_vendor(f.org_id) or public.is_org_member(f.org_id)) then return '[]'::jsonb; end if;
  b := f.config->'booking';
  if not coalesce((b->>'enabled')::boolean, false) then return '[]'::jsonb; end if;
  cap := greatest(coalesce((b->>'capacity')::int, 1), 1);
  notice := coalesce((b->>'min_notice_days')::int, 1);
  horizon := coalesce((b->>'horizon_days')::int, 90);
  wd := coalesce(array(select jsonb_array_elements_text(b->'weekdays')::int), array[0,1,2,3,4,5]);
  for i in 0 .. least(greatest(p_days, 1), 120) - 1 loop
    d := p_from + i;
    select count(*) into booked from public.order_items oi join public.orders o on o.id = oi.order_id
     where oi.offering_id = p_offering and oi.selection->>'date' = d::text and o.status not in ('declined', 'cancelled');
    blocked := d < current_date + notice or d > current_date + horizon or not (extract(dow from d)::int = any(wd))
      or exists (select 1 from public.booking_blocks x where x.org_id = f.org_id and x.day = d and (x.offering_id is null or x.offering_id = p_offering));
    out := out || jsonb_build_object('day', d, 'available', not blocked and booked < cap, 'left', case when blocked then 0 else greatest(cap - booked, 0) end);
  end loop;
  return out;
end; $$;

create or replace function public.place_order(p_buyer_org uuid, p_cart_item_ids uuid[], p_fulfillment text, p_address jsonb, p_note text)
 RETURNS uuid[]
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
declare
  ci record; r jsonb; v_vendor uuid; v_orders uuid[] := '{}'; v_order uuid; v_sub int; v_ship int; v_exempt boolean; v_bps int;
  v_comm numeric; v_lead int; v_cat uuid; v_brief jsonb; v_err text[];
  v_items jsonb; v_code text; v_promo uuid; v_disc int; v_day date;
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

revoke execute on function public.offering_booking(uuid) from public;
revoke execute on function public.offering_calendar(uuid, date, int) from public;
grant execute on function public.offering_booking(uuid) to anon, authenticated;
grant execute on function public.offering_calendar(uuid, date, int) to anon, authenticated;
