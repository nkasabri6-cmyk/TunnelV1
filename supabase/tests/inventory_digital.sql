-- Inventory, variants and digital delivery (M67): an order takes stock (all or nothing), a sold-out variant refuses the
-- order and alerts the business, cancelling returns the units once; digital files reach only the buyer, and only once
-- the order is ready; only the business edits variants or attaches files. Always rolls back.
do $$
declare
  u_v uuid := gen_random_uuid(); u_x uuid := gen_random_uuid(); u_c uuid := gen_random_uuid();
  org_v uuid; org_x uuid; org_c uuid; cat uuid; off uuid; dig uuid; phys uuid; o1 uuid; o2 uuid; o3 uuid; fid uuid; n int; ok boolean; checks int := 0;
  cfg jsonb := '{"pricing":{"mode":"fixed","unit":"piece","base_price":1000,"quantity":{"min":1,"max":100,"step":1}},"options":[{"key":"size","type":"select","required":true,"label":{"he":"מידה"},"choices":[{"value":"m","label":{"he":"M"}},{"value":"l","label":{"he":"L"}}]}],"rules":[]}';
begin
  update public.feature_flags set enabled = true where key in ('auth.signup_open');
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_v, 'iv@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_x, 'ix@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_c, 'ic@t.test', 'authenticated', 'authenticated', '{"full_name":"Inv Customer"}', '00000000-0000-0000-0000-000000000000');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select (public.create_organization('Inv Shop', 'inv-shop', '{promo_products}')).id into org_v;
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  select (public.create_organization('Other Shop', 'inv-other', '{promo_products}')).id into org_x;
  perform set_config('request.jwt.claims', json_build_object('sub', u_c, 'role', 'authenticated')::text, true);
  select (public.create_organization('Inv Customer', 'inv-cust', '{customer}')).id into org_c;
  execute 'reset role';
  perform set_config('tunnel.internal', 'on', true);
  update public.organizations set vendor_status = 'approved' where id = org_v;
  perform set_config('tunnel.internal', 'off', true);
  select id into cat from public.categories where slug = 'branded-apparel';
  insert into public.offerings(org_id, category_id, kind, status, slug, title, config, published_at, stock, created_by)
  values (org_v, cat, 'physical', 'published', 'inv-shirts', 'Inv shirts', cfg, now(), 5, u_v) returning id into off;
  insert into public.offerings(org_id, category_id, kind, status, slug, title, config, published_at, created_by)
  values (org_v, (select id from public.categories where slug = 'social-templates'), 'digital', 'published', 'inv-pack', 'Inv pack',
          '{"pricing":{"mode":"fixed","unit":"piece","base_price":1000,"quantity":{"min":1,"max":1}},"options":[],"rules":[]}', now(), u_v) returning id into dig;
  phys := off;
  insert into public.offering_variants(offering_id, options, sku, stock) values (off, '{"size":"l"}', 'L-1', 1);

  -- availability: the product count, narrowed by a matching variant
  if public.offering_available(off, '{"options":{"size":"m"}}') <> 5 or public.offering_available(off, '{"options":{"size":"l"}}') <> 1
     or public.offering_available(dig, '{}') is not null then raise exception 'FAIL availability'; end if;
  checks := checks + 1;

  perform set_config('tunnel.internal', 'on', true);
  insert into public.orders(vendor_org_id, buyer_org_id, buyer_user_id, status, fulfillment, subtotal, vat_exempt, vat, total, commission_bps, commission, lead_days)
  values (org_v, org_c, u_c, 'pending_vendor', 'pickup', 3000, false, 540, 3540, 1000, 300, 3) returning id into o1;
  insert into public.order_items(order_id, offering_id, category_id, title, price, selection, price_lines, lead_days)
  values (o1, off, cat, 'Inv shirts', 3000, '{"quantity":3,"options":{"size":"m"}}', '[]', 3);
  if (select stock from public.offerings where id = off) <> 2 then raise exception 'FAIL stock not taken'; end if;
  checks := checks + 1;
  -- more than what is left: refused, nothing taken
  insert into public.orders(vendor_org_id, buyer_org_id, buyer_user_id, status, fulfillment, subtotal, vat_exempt, vat, total, commission_bps, commission, lead_days)
  values (org_v, org_c, u_c, 'pending_vendor', 'pickup', 3000, false, 540, 3540, 1000, 300, 3) returning id into o2;
  begin
    insert into public.order_items(order_id, offering_id, category_id, title, price, selection, price_lines, lead_days)
    values (o2, off, cat, 'Inv shirts', 3000, '{"quantity":3,"options":{"size":"m"}}', '[]', 3);
    raise exception 'FAIL oversold';
  exception when others then if sqlerrm not like 'out of stock%' then raise exception 'FAIL oversell error: %', sqlerrm; end if; end;
  if (select stock from public.offerings where id = off) <> 2 then raise exception 'FAIL partial take'; end if;
  checks := checks + 1;
  -- the last L: both counts go down, the business is alerted that the variant ran out
  insert into public.order_items(order_id, offering_id, category_id, title, price, selection, price_lines, lead_days)
  values (o2, off, cat, 'Inv shirts', 1000, '{"quantity":1,"options":{"size":"l"}}', '[]', 3);
  if (select stock from public.offering_variants where offering_id = off) <> 0 or (select stock from public.offerings where id = off) <> 1 then raise exception 'FAIL variant take'; end if;
  if not exists (select 1 from public.email_outbox where template_key = 'business.automation' and org_id = org_v and payload->>'recipe' = 'out_of_stock') then raise exception 'FAIL no sold-out alert'; end if;
  begin
    insert into public.order_items(order_id, offering_id, category_id, title, price, selection, price_lines, lead_days)
    values (o2, off, cat, 'Inv shirts', 1000, '{"quantity":1,"options":{"size":"l"}}', '[]', 3);
    raise exception 'FAIL sold-out variant sold';
  exception when others then if sqlerrm not like 'out of stock%' then raise; end if; end;
  checks := checks + 1;
  -- cancelling gives the units back, once
  update public.orders set status = 'cancelled' where id = o1;
  update public.orders set status = 'cancelled' where id = o1;
  if (select stock from public.offerings where id = off) <> 4 then raise exception 'FAIL not returned: %', (select stock from public.offerings where id = off); end if;
  update public.orders set status = 'declined' where id = o2;
  if (select stock from public.offering_variants where offering_id = off) <> 1 or (select stock from public.offerings where id = off) <> 5 then raise exception 'FAIL variant not returned'; end if;
  checks := checks + 1;

  -- digital delivery
  insert into public.orders(vendor_org_id, buyer_org_id, buyer_user_id, status, fulfillment, subtotal, vat_exempt, vat, total, commission_bps, commission, lead_days)
  values (org_v, org_c, u_c, 'accepted', 'digital', 1000, false, 180, 1180, 1000, 100, 1) returning id into o3;
  insert into public.order_items(order_id, offering_id, category_id, title, price, selection, price_lines, lead_days)
  values (o3, dig, (select category_id from public.offerings where id = dig), 'Inv pack', 1000, '{"quantity":1}', '[]', 1);
  insert into public.file_assets(org_id, entity_type, entity_id, path, name, mime, size, purpose, uploaded_by)
  values (org_v, 'offering', dig, org_v || '/' || gen_random_uuid() || '-pack.zip', 'pack.zip', 'application/zip', 1000, 'deliverable', u_v) returning id into fid;
  perform set_config('tunnel.internal', 'off', true);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_c, 'role', 'authenticated')::text, true);
  if public.can_read_file(fid) then raise exception 'FAIL file before ready'; end if;
  select count(*) into n from public.file_assets where id = fid; if n <> 0 then raise exception 'FAIL file row visible before ready'; end if;
  checks := checks + 1;
  execute 'reset role';
  perform set_config('tunnel.internal', 'on', true); update public.orders set status = 'ready' where id = o3; perform set_config('tunnel.internal', 'off', true);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_c, 'role', 'authenticated')::text, true);
  if not public.can_read_file(fid) then raise exception 'FAIL buyer cannot download'; end if;
  select count(*) into n from public.file_assets where id = fid; if n <> 1 then raise exception 'FAIL buyer sees no file'; end if;
  if public.can_attach_file(org_c, 'offering', dig) then raise exception 'FAIL buyer may attach'; end if;
  checks := checks + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  if public.can_read_file(fid) then raise exception 'FAIL stranger downloads'; end if;
  if public.can_attach_file(org_x, 'offering', dig) then raise exception 'FAIL stranger attaches'; end if;
  begin insert into public.offering_variants(offering_id, options, stock) values (off, '{"size":"m"}', 99); raise exception 'FAIL stranger variant';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.set_offering_stock(off, 999); raise exception 'FAIL stranger stock'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  checks := checks + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  if not public.can_attach_file(org_v, 'offering', dig) or public.can_attach_file(org_v, 'offering', phys) then raise exception 'FAIL vendor attach rules'; end if;
  insert into public.offering_variants(offering_id, options, sku, stock) values (off, '{"size":"m"}', 'M-1', 10);
  perform public.set_offering_stock(off, null);
  begin perform public.set_offering_stock(off, -1); raise exception 'FAIL negative stock'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  execute 'reset role';
  if public.offering_available(off, '{"options":{"size":"m"}}') <> 10 or public.offering_available(off, '{"options":{}}') is not null then raise exception 'FAIL availability after edit'; end if;
  checks := checks + 1;
  raise exception 'INVENTORY DIGITAL TESTS PASSED (% checks)', checks;
end $$;
