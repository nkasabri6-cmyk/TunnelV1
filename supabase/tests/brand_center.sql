-- Brand center (M51): own brand next to client brands, brand files visible to the workspace only, a buyer shares
-- chosen brand files on an order and the business sees exactly those (and loses them when unshared), another
-- workspace can't share foreign files; review photos: author only, own folder, max 4. Always rolls back.
do $$
declare
  u_b uuid := gen_random_uuid(); u_v uuid := gen_random_uuid(); u_x uuid := gen_random_uuid();
  org_b uuid; org_v uuid; org_x uuid; br uuid; br_x uuid; f_logo uuid; f_font uuid; f_x uuid; ord uuid; rv uuid;
  ok boolean; n int; checks int := 0;
begin
  update public.feature_flags set enabled = true where key = 'auth.signup_open';
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_b, 'b-brand@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_v, 'v-brand@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_x, 'x-brand@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select (public.create_organization('Print V', 'print-v-brand', '{print_house}')).id into org_v;
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  select (public.create_organization('Other X', 'other-x-brand', '{customer}')).id into org_x;
  insert into public.client_brands(org_id, name, colors) values (org_x, 'X brand', array['#000000']) returning id into br_x;
  f_x := public.register_file(org_x, 'brand', br_x, org_x::text || '/' || gen_random_uuid()::text || '-x.png', 'x.png', 'image/png', 100, 'general');

  -- 1. the buyer keeps its own brand (no client contact), with fonts and guidelines, and adds files
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  select (public.create_organization('Bakery B', 'bakery-b-brand', '{customer}')).id into org_b;
  insert into public.client_brands(org_id, name, colors, fonts, guidelines, voice)
  values (org_b, 'Bakery', array['#351E28', '#D7EFFF'], array['Rubik'], 'Logo on light backgrounds only', 'Warm') returning id into br;
  begin insert into public.client_brands(org_id, name, fonts) values (org_b, 'Bad', array['']); ok := false; exception when others then ok := sqlerrm = 'invalid font'; end;
  if not ok then raise exception 'FAIL font check'; end if;
  f_logo := public.register_file(org_b, 'brand', br, org_b::text || '/' || gen_random_uuid()::text || '-logo.svg', 'logo.svg', 'image/svg+xml', 2000, 'general');
  f_font := public.register_file(org_b, 'brand', br, org_b::text || '/' || gen_random_uuid()::text || '-Rubik.woff2', 'Rubik.woff2', 'font/woff2', 50000, 'general');
  select count(*) into n from public.file_assets where entity_type = 'brand' and entity_id = br; if n <> 2 then raise exception 'FAIL brand files %', n; end if;
  checks := checks + 2;

  -- 2. other workspaces see neither the brand nor its files; can't attach to it
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select count(*) into n from public.client_brands where org_id = org_b; if n <> 0 then raise exception 'FAIL brand leaks'; end if;
  select count(*) into n from public.file_assets where entity_id = br; if n <> 0 then raise exception 'FAIL brand files leak'; end if;
  begin perform public.register_file(org_v, 'brand', br, org_v::text || '/' || gen_random_uuid()::text || '-y.png', 'y.png', 'image/png', 10); ok := false;
  exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL attach to foreign brand'; end if;
  checks := checks + 3;

  -- 3. an order: the buyer shares the logo only; the business sees exactly that file
  execute 'reset role';
  insert into public.orders(buyer_org_id, buyer_user_id, vendor_org_id, status, fulfillment, subtotal, vat_exempt, vat, total, commission_bps, commission, lead_days)
  values (org_b, u_b, org_v, 'accepted', 'pickup', 100000, false, 18000, 118000, 1000, 10000, 3) returning id into ord;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  begin perform public.share_brand_files(ord, array[f_x], true); ok := false; exception when others then ok := sqlerrm like '%not a brand file%'; end;
  if not ok then raise exception 'FAIL share foreign file'; end if;
  if public.share_brand_files(ord, array[f_logo], true) <> 1 then raise exception 'FAIL share'; end if;
  if public.share_brand_files(ord, array[f_logo], true) <> 0 then raise exception 'FAIL share twice'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select count(*) into n from public.file_assets where entity_id = br; if n <> 1 then raise exception 'FAIL business sees shared only %', n; end if;
  if not public.can_read_file(f_logo) or public.can_read_file(f_font) then raise exception 'FAIL can_read_file'; end if;
  if not exists (select 1 from public.brand_file_shares where order_id = ord) then raise exception 'FAIL share visible to business'; end if;
  begin perform public.share_brand_files(ord, array[f_logo], false); ok := false; exception when others then ok := sqlerrm = 'forbidden'; end;
  if not ok then raise exception 'FAIL business unshares'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  if public.can_read_file(f_logo) then raise exception 'FAIL stranger reads shared'; end if;
  checks := checks + 6;

  -- 4. unshare: the business loses it
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  perform public.share_brand_files(ord, array[f_logo], false);
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  if public.can_read_file(f_logo) then raise exception 'FAIL unshared still readable'; end if;
  checks := checks + 1;

  -- 5. review photos
  execute 'reset role';
  update public.orders set status = 'completed' where id = ord;
  insert into public.reviews(order_id, vendor_org_id, buyer_org_id, author_id, rating, body) values (ord, org_v, org_b, u_b, 5, 'Great') returning id into rv;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  begin perform public.set_review_photos(rv, array[org_b::text || '/reviews/' || gen_random_uuid()::text || '.jpg']); ok := false; exception when others then ok := sqlerrm = 'forbidden'; end;
  if not ok then raise exception 'FAIL business sets photos'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  begin perform public.set_review_photos(rv, array[org_v::text || '/reviews/' || gen_random_uuid()::text || '.jpg']); ok := false; exception when others then ok := sqlerrm = 'invalid photo path'; end;
  if not ok then raise exception 'FAIL foreign folder'; end if;
  begin perform public.set_review_photos(rv, array_fill(org_b::text || '/reviews/' || gen_random_uuid()::text || '.jpg', array[5])); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL more than 4'; end if;
  perform public.set_review_photos(rv, array[org_b::text || '/reviews/' || gen_random_uuid()::text || '.webp']);
  if (select cardinality(photos) from public.reviews where id = rv) <> 1 then raise exception 'FAIL photos saved'; end if;
  checks := checks + 4;

  execute 'reset role';
  raise exception 'BRAND CENTER TESTS PASSED (% checks)', checks;
end $$;
