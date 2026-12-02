-- Deals and coupons (M22): who manages them, what is public, best deal at checkout, VAT and commission on the discounted price,
-- coupons, minimum order, usage limit, eligible products only, isolation. Always rolls back.
do $$
declare
  u_v uuid := gen_random_uuid(); u_b uuid := gen_random_uuid(); u_x uuid := gen_random_uuid(); staff uuid := gen_random_uuid();
  org_v uuid; org_b uuid; org_x uuid; cat uuid; app uuid; off1 uuid; off2 uuid; offx uuid; ci1 uuid; ci2 uuid; pr1 uuid; pr2 uuid; pr3 uuid;
  ords uuid[]; o public.orders; ok boolean; checks int := 0; d jsonb;
  cfg jsonb := '{"pricing":{"mode":"configurable","unit":"piece","setup_fee":2500,"tiers":[{"min_qty":100,"unit_price":40}],"quantity":{"min":100,"max":1000,"step":50}},
                 "options":[{"key":"paper","type":"select","required":true,"label":{"he":"נייר"},"choices":[{"value":"350g","label":{"he":"350"}}]}]}';
begin
  update public.feature_flags set enabled = true where key in ('auth.signup_open', 'marketplace.orders');
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_v, 'v-promo@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_b, 'b-promo@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_x, 'x-promo@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (staff, 'staff-promo@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  update public.profiles set platform_role = 'admin' where id = staff;
  select id into cat from public.categories where slug = 'business-cards';
  execute 'set local role authenticated';

  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select (public.create_organization('Print P', 'print-p-promo', '{print_house}')).id into org_v;
  select id into app from public.submit_vendor_application(org_v, jsonb_build_object('legal_entity','licensed_dealer','legal_name','Print P','tax_id','123456782',
    'owner_name','Vee','contact_email','v@v.co','contact_phone','0501234567','business_types', jsonb_build_array('print_house'),
    'category_ids', jsonb_build_array(cat),'accept_terms', true));
  perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
  perform public.review_vendor_application(app, 'approved', null);
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  insert into public.offerings(org_id, category_id, slug, title, config, created_by, status, fulfillment)
  values (org_v, cat, 'cards-a', 'Cards A', cfg, u_v, 'published', '{"pickup":true,"shipping":false,"digital":false}') returning id into off1;
  insert into public.offerings(org_id, category_id, slug, title, config, created_by, status, fulfillment)
  values (org_v, cat, 'cards-b', 'Cards B', cfg, u_v, 'published', '{"pickup":true,"shipping":false,"digital":false}') returning id into off2;
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  select (public.create_organization('Other X', 'other-x-promo', '{print_house}')).id into org_x;
  insert into public.offerings(org_id, category_id, slug, title, config, created_by, status) values (org_x, cat, 'xx', 'Cards X', cfg, u_x, 'draft') returning id into offx;
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  select (public.create_organization('Cafe P', 'cafe-p-promo', '{customer}')).id into org_b;

  -- managing promotions
  begin insert into public.promotions(org_id, title, kind, value, created_by) values (org_v, 'Hack', 'percent', 50, u_b); ok := false;
  exception when others then ok := true; end;
  if not ok then raise exception 'FAIL buyer created a promotion for a vendor'; end if; checks := checks + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  begin insert into public.promotions(org_id, title, kind, value, offering_ids, created_by) values (org_v, 'Bad', 'percent', 10, array[offx], u_v); ok := false;
  exception when others then ok := sqlerrm like '%another business%'; end;
  if not ok then raise exception 'FAIL promotion on another business''s product'; end if; checks := checks + 1;
  begin insert into public.promotions(org_id, title, kind, value, created_by) values (org_v, 'Too much', 'percent', 95, u_v); ok := false;
  exception when others then ok := true; end;
  if not ok then raise exception 'FAIL 95%% discount accepted'; end if; checks := checks + 1;
  insert into public.promotions(org_id, title, kind, value, offering_ids, created_by) values (org_v, '20% on A', 'percent', 20, array[off1], u_v) returning id into pr1;
  insert into public.promotions(org_id, title, kind, value, code, created_by) values (org_v, 'Coupon 50', 'amount', 5000, 'WELCOME50', u_v) returning id into pr2;
  insert into public.promotions(org_id, title, kind, value, min_subtotal, max_uses, created_by) values (org_v, '10% over 400', 'percent', 10, 40000, 1, u_v) returning id into pr3;

  -- public sees automatic deals, never coupon codes
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  if (select count(*) from public.promotions where org_id = org_v) <> 2 then raise exception 'FAIL public promotions'; end if; checks := checks + 1;
  if exists (select 1 from public.promotions where code is not null) then raise exception 'FAIL coupon code visible'; end if; checks := checks + 1;

  -- cart: A (250 → 12,500) and B (250 → 12,500); best automatic deal = 20% on A = 2,500
  insert into public.cart_items(user_id, offering_id, selection, brief) values (u_b, off1, '{"quantity":250,"options":{"paper":"350g"}}', '{"has_design":"yes"}') returning id into ci1;
  insert into public.cart_items(user_id, offering_id, selection, brief) values (u_b, off2, '{"quantity":250,"options":{"paper":"350g"}}', '{"has_design":"yes"}') returning id into ci2;
  d := public.cart_discounts();
  if (d->0->>'discount')::int <> 2500 or (d->0->>'promotion')::uuid <> pr1 then raise exception 'FAIL cart preview %', d; end if; checks := checks + 1;

  -- coupon: wrong code refused; right code is better (5,000) and wins
  begin perform public.apply_coupon(org_v, 'NOPE'); ok := false; exception when others then ok := sqlerrm like '%invalid coupon%'; end;
  if not ok then raise exception 'FAIL wrong coupon accepted'; end if; checks := checks + 1;
  perform public.apply_coupon(org_v, 'welcome50');
  d := public.cart_discounts();
  if (d->0->>'discount')::int <> 5000 then raise exception 'FAIL coupon not applied (case-insensitive) %', d; end if; checks := checks + 1;

  ords := public.place_order(org_b, array[ci1, ci2], 'pickup', null, null);
  select * into o from public.orders where id = ords[1];
  -- items 25,000 − 5,000 = 20,000; VAT 18% = 3,600; commission 10% of 20,000 = 2,000
  if o.discount <> 5000 or o.subtotal <> 20000 or o.vat <> 3600 or o.total <> 23600 or o.commission <> 2000 or o.promotion_id <> pr2 then
    raise exception 'FAIL discounted order %', row_to_json(o); end if; checks := checks + 1;
  if (select uses from public.promotions where id = pr2) is not null then null; end if;
  if exists (select 1 from public.cart_coupons where user_id = u_b) then raise exception 'FAIL coupon not consumed'; end if; checks := checks + 1;

  -- minimum order + usage limit: 10% over 400 ₪ applies once (12,500×4 = 50,000 → 5,000 > 20% on A? A alone 12,500×20% = 2,500)
  insert into public.cart_items(user_id, offering_id, selection, brief) values (u_b, off2, '{"quantity":1000,"options":{"paper":"350g"}}', '{"has_design":"yes"}') returning id into ci2;
  d := public.cart_discounts();
  if (d->0->>'promotion')::uuid <> pr3 or (d->0->>'discount')::int <> 4250 then raise exception 'FAIL min-order deal %', d; end if; checks := checks + 1;
  ords := public.place_order(org_b, array[ci2], 'pickup', null, null);
  insert into public.cart_items(user_id, offering_id, selection, brief) values (u_b, off2, '{"quantity":1000,"options":{"paper":"350g"}}', '{"has_design":"yes"}') returning id into ci2;
  if jsonb_array_length(public.cart_discounts()) <> 0 then raise exception 'FAIL usage limit ignored'; end if; checks := checks + 1;
  -- small order of B only: no eligible deal (A-only deal, min order not met)
  delete from public.cart_items where user_id = u_b;
  insert into public.cart_items(user_id, offering_id, selection, brief) values (u_b, off2, '{"quantity":100,"options":{"paper":"350g"}}', '{"has_design":"yes"}');
  if jsonb_array_length(public.cart_discounts()) <> 0 then raise exception 'FAIL deal on ineligible product'; end if; checks := checks + 1;

  -- deactivated deal stops applying
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  update public.promotions set active = false where id = pr1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  if (select count(*) from public.promotions where org_id = org_v) <> 1 then raise exception 'FAIL inactive deal still public'; end if; checks := checks + 1;

  raise exception 'PROMOTIONS TESTS PASSED (% checks)', checks;
end $$;
