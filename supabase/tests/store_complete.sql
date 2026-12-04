-- Store Manager completion (M33): bundle → cart → checkout at bundle price; tampering and changes lose the bundle price;
-- deals and bundles never stack; availability/policies; customer stats and admin quality permissions. Always rolls back.
do $$
declare
  u_v uuid := gen_random_uuid(); u_b uuid := gen_random_uuid(); u_c uuid := gen_random_uuid(); staff uuid := gen_random_uuid();
  org_v uuid; org_b uuid; org_c uuid; off1 uuid; off2 uuid; pk uuid; ok boolean; n int; checks int := 0; d jsonb; ords uuid[]; o record; ci uuid;
  cfg jsonb := '{"pricing":{"mode":"fixed","unit":"piece","base_price":5000,"quantity":{"min":1,"max":500}}}';
  brief jsonb := '{"has_design":"yes"}';
begin
  update public.feature_flags set enabled = true where key in ('auth.signup_open', 'marketplace.orders');
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_v, 'kv@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_b, 'kb@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_c, 'kc@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (staff, 'kstaff@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  update public.profiles set platform_role = 'admin' where id = staff;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select (public.create_organization('Bundle V', 'bundle-v', '{print_house}')).id into org_v;
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  select (public.create_organization('Bundle B', 'bundle-b', '{customer}')).id into org_b;
  perform set_config('request.jwt.claims', json_build_object('sub', u_c, 'role', 'authenticated')::text, true);
  select (public.create_organization('Bundle C', 'bundle-c', '{customer}')).id into org_c;
  execute 'reset role';
  perform set_config('tunnel.internal', 'on', true);
  update public.organizations set vendor_status = 'approved' where id = org_v;
  perform set_config('tunnel.internal', 'off', true);
  insert into public.offerings(org_id, category_id, kind, status, slug, title, config, price_from, published_at, fulfillment)
  select org_v, (select id from public.categories where slug = 'business-cards'), 'physical', 'published', 'k1', 'Cards', cfg, 5000, now(), '{"pickup":true,"shipping":false,"digital":false}' returning id into off1;
  insert into public.offerings(org_id, category_id, kind, status, slug, title, config, price_from, published_at, fulfillment)
  select org_v, (select id from public.categories where slug = 'business-cards'), 'physical', 'published', 'k2', 'Flyers', cfg, 5000, now(), '{"pickup":true,"shipping":false,"digital":false}' returning id into off2;
  insert into public.store_packages(org_id, title, price, items) values (org_v, 'Starter', 30000,
    jsonb_build_array(jsonb_build_object('offering_id', off1, 'qty', 4), jsonb_build_object('offering_id', off2, 'qty', 4))) returning id into pk;

  execute 'set local role authenticated';
  -- 1. availability and policies saved on the page; invalid availability refused
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  insert into public.vendor_pages(org_id, availability, away_until, policies) values (org_v, 'busy', null, '{"cancellation":"Free until printing starts"}');
  begin update public.vendor_pages set availability = 'closed' where org_id = org_v; ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL bad availability'; end if;
  -- store font (M37): only the self-hosted set
  update public.vendor_pages set font = 'heebo' where org_id = org_v;
  begin update public.vendor_pages set font = 'comic-sans' where org_id = org_v; ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL unknown font'; end if;
  checks := checks + 1;
  if (public.public_vendor('bundle-v')->'page'->>'availability') <> 'busy' or (public.public_vendor('bundle-v')->'page'->'policies'->>'cancellation') is null then raise exception 'FAIL public page'; end if;
  checks := checks + 2;
  -- the business can't buy its own bundle
  begin perform public.add_package_to_cart(pk, brief); ok := false; exception when others then ok := sqlerrm like '%own store%'; end;
  if not ok then raise exception 'FAIL own bundle'; end if; checks := checks + 1;

  -- 2. buyer: questions shown once; brief required; bundle goes into the cart; saving shown
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  if jsonb_array_length(public.package_brief_fields(pk)) < 1 then raise exception 'FAIL brief fields'; end if;
  begin perform public.add_package_to_cart(pk, '{}'); ok := false; exception when others then ok := sqlerrm like '%brief incomplete%'; end;
  if not ok then raise exception 'FAIL brief required'; end if;
  if public.add_package_to_cart(pk, brief) <> 2 then raise exception 'FAIL add bundle'; end if;
  perform public.add_package_to_cart(pk, brief);  -- adding again replaces, not doubles
  select count(*) into n from public.cart_items where user_id = u_b; if n <> 2 then raise exception 'FAIL bundle doubled %', n; end if;
  d := public.cart_discounts() -> 0;
  if (d->>'package')::uuid <> pk or (d->>'discount')::int <> 10000 then raise exception 'FAIL bundle saving %', d; end if;
  checks := checks + 5;

  -- 3. tampering: a pricier selection under the bundle id loses the bundle price
  update public.cart_items set selection = jsonb_build_object('quantity', 40) where user_id = u_b and offering_id = off1;
  if coalesce((public.cart_discounts() -> 0 ->> 'discount')::int, 0) <> 0 then raise exception 'FAIL tampered bundle still discounted'; end if;
  -- a missing item loses it too
  perform public.add_package_to_cart(pk, brief);
  delete from public.cart_items where user_id = u_b and offering_id = off2;
  if coalesce((public.cart_discounts() -> 0 ->> 'discount')::int, 0) <> 0 then raise exception 'FAIL incomplete bundle discounted'; end if;
  checks := checks + 2;

  -- 4. checkout at the bundle price; order keeps the bundle; commission on the discounted subtotal
  perform public.add_package_to_cart(pk, brief);
  ords := public.place_order(org_b, (select array_agg(id) from public.cart_items where user_id = u_b), 'pickup', null, null);
  select * into o from public.orders where id = ords[1];
  if o.subtotal <> 30000 or o.discount <> 10000 or o.package_id <> pk or o.promotion_id is not null or o.commission <> 3000 or o.total <> 35400 then raise exception 'FAIL bundle order %', row_to_json(o); end if;
  checks := checks + 1;

  -- 5. deals and bundles don't stack: a bigger store deal wins instead
  execute 'reset role';
  insert into public.promotions(org_id, title, kind, value) values (org_v, 'Half off', 'percent', 50);
  execute 'set local role authenticated';
  perform public.add_package_to_cart(pk, brief);
  d := public.cart_discounts() -> 0;
  if (d->>'package') is not null or (d->>'discount')::int <> 20000 then raise exception 'FAIL stacking %', d; end if;
  delete from public.cart_items where user_id = u_b;
  checks := checks + 1;

  -- 6. customer stats: business only; one new customer
  begin perform public.store_customer_stats(org_v, 30); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL outsider stats'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  d := public.store_customer_stats(org_v, 30);
  if (d->>'new')::int <> 1 or (d->>'returning')::int <> 0 or (d->>'orders')::int <> 1 then raise exception 'FAIL stats %', d; end if;
  checks := checks + 2;

  -- 7. admin quality center: staff only
  begin perform * from public.admin_store_quality(); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL non-staff quality'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
  select count(*) into n from public.admin_store_quality() where org_id = org_v and availability = 'busy';
  if n <> 1 then raise exception 'FAIL staff quality'; end if;
  checks := checks + 2;
  execute 'reset role';
  raise exception 'STORE COMPLETE TESTS PASSED (% checks)', checks;
end $$;
