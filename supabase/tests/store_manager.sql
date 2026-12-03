-- Store Manager (M30): page content guards, collections, packages, request → quote, view counts, quality. Always rolls back.
do $$
declare
  u_v uuid := gen_random_uuid(); u_w uuid := gen_random_uuid(); u_b uuid := gen_random_uuid();
  org_v uuid; org_w uuid; org_b uuid; off1 uuid; off2 uuid; off_w uuid; col uuid; pk uuid; rq uuid; ok boolean; checks int := 0; n int; q jsonb;
begin
  update public.feature_flags set enabled = true where key = 'auth.signup_open';
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_v, 'sv@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_w, 'sw@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_b, 'sb@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select (public.create_organization('Store V', 'store-v', '{print_house}')).id into org_v;
  perform set_config('request.jwt.claims', json_build_object('sub', u_w, 'role', 'authenticated')::text, true);
  select (public.create_organization('Store W', 'store-w', '{print_house}')).id into org_w;
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  select (public.create_organization('Store Buyer', 'store-buyer', '{customer}')).id into org_b;
  execute 'reset role';
  perform set_config('tunnel.internal', 'on', true);
  update public.organizations set vendor_status = 'approved' where id in (org_v, org_w);
  perform set_config('tunnel.internal', 'off', true);
  insert into public.offerings(org_id, category_id, kind, status, slug, title, config, price_from, published_at)
  select org_v, (select id from public.categories where slug = 'business-cards'), 'physical', 'published', 'cards', 'Cards', '{"pricing":{"mode":"fixed","unit":"piece","base_price":5000,"quantity":{"min":1,"max":5}}}', 5000, now() returning id into off1;
  insert into public.offerings(org_id, category_id, kind, status, slug, title, config, price_from, published_at)
  select org_v, (select id from public.categories where slug = 'business-cards'), 'physical', 'published', 'flyers', 'Flyers', '{"pricing":{"mode":"fixed","unit":"piece","base_price":3000,"quantity":{"min":1,"max":5}}}', 3000, now() returning id into off2;
  insert into public.offerings(org_id, category_id, kind, status, slug, title, config, price_from, published_at)
  select org_w, (select id from public.categories where slug = 'business-cards'), 'physical', 'published', 'w-cards', 'W cards', '{"pricing":{"mode":"fixed","unit":"piece","base_price":4000,"quantity":{"min":1,"max":5}}}', 4000, now() returning id into off_w;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  -- 1. page content guards
  insert into public.vendor_pages(org_id, tagline, phone, city, featured, gallery, videos)
  values (org_v, 'Print', '050-1234567', 'Haifa', array[off1], array[org_v || '/store/a.jpg', org_v || '/store/b.jpg', org_v || '/store/c.jpg'],
          '[{"url":"https://www.youtube.com/watch?v=abcdefghijk","title":"Shop"}]');
  checks := checks + 1;
  begin update public.vendor_pages set gallery = array[org_w || '/store/x.jpg'] where org_id = org_v; ok := false; exception when others then ok := sqlerrm like '%belong%'; end;
  if not ok then raise exception 'FAIL foreign gallery image'; end if; checks := checks + 1;
  begin update public.vendor_pages set logo_path = org_w || '/logo.png' where org_id = org_v; ok := false; exception when others then ok := sqlerrm like '%belong%'; end;
  if not ok then raise exception 'FAIL foreign logo'; end if; checks := checks + 1;
  begin update public.vendor_pages set videos = '[{"url":"https://evil.example/v.mp4"}]' where org_id = org_v; ok := false; exception when others then ok := sqlerrm like '%YouTube%'; end;
  if not ok then raise exception 'FAIL bad video'; end if; checks := checks + 1;
  begin update public.vendor_pages set featured = array[off_w] where org_id = org_v; ok := false; exception when others then ok := sqlerrm like '%own%'; end;
  if not ok then raise exception 'FAIL foreign featured'; end if; checks := checks + 1;
  begin update public.vendor_pages set sections = array['hacker'] where org_id = org_v; ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL unknown section'; end if; checks := checks + 1;
  -- 2. another business can't touch V's page or collections
  perform set_config('request.jwt.claims', json_build_object('sub', u_w, 'role', 'authenticated')::text, true);
  update public.vendor_pages set tagline = 'hacked' where org_id = org_v;
  if (select tagline from public.vendor_pages where org_id = org_v) = 'hacked' then raise exception 'FAIL foreign page edit'; end if; checks := checks + 1;
  begin insert into public.store_collections(org_id, name) values (org_v, 'X'); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL foreign collection'; end if; checks := checks + 1;
  -- 3. collections: own products only
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  insert into public.store_collections(org_id, name) values (org_v, 'Cards') returning id into col;
  insert into public.store_collection_items(collection_id, offering_id) values (col, off1);
  begin insert into public.store_collection_items(collection_id, offering_id) values (col, off_w); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL foreign product in collection'; end if; checks := checks + 1;
  -- 4. packages: own products only, at least two, public sees only active
  begin insert into public.store_packages(org_id, title, price, items) values (org_v, 'Bad', 1000, jsonb_build_array(jsonb_build_object('offering_id', off1, 'qty', 1), jsonb_build_object('offering_id', off_w, 'qty', 1)));
        ok := false; exception when others then ok := sqlerrm like '%own%'; end;
  if not ok then raise exception 'FAIL foreign package item'; end if; checks := checks + 1;
  begin insert into public.store_packages(org_id, title, price, items) values (org_v, 'One', 1000, jsonb_build_array(jsonb_build_object('offering_id', off1, 'qty', 1))); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL one-item package'; end if; checks := checks + 1;
  insert into public.store_packages(org_id, title, price, items) values (org_v, 'Starter', 6000,
    jsonb_build_array(jsonb_build_object('offering_id', off1, 'qty', 1), jsonb_build_object('offering_id', off2, 'qty', 1))) returning id into pk;
  insert into public.store_packages(org_id, title, price, items, active) values (org_v, 'Hidden', 6000,
    jsonb_build_array(jsonb_build_object('offering_id', off1, 'qty', 1), jsonb_build_object('offering_id', off2, 'qty', 1)), false);
  if public.package_value(pk) <> 8000 then raise exception 'FAIL package value %', public.package_value(pk); end if; checks := checks + 1;
  execute 'reset role'; execute 'set local role anon';
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  select count(*) into n from public.store_packages where org_id = org_v; if n <> 1 then raise exception 'FAIL anon sees % packages', n; end if; checks := checks + 1;
  -- 5. anonymous view counting (aggregated), no read access
  perform public.track_store_view(org_v); perform public.track_store_view(org_v); perform public.track_store_view(org_v, off1);
  begin perform public.track_store_view(org_v, off_w); exception when others then null; end;
  select count(*) into n from public.store_views; if n <> 0 then raise exception 'FAIL anon reads views'; end if; checks := checks + 1;
  execute 'reset role';
  if (select views from public.store_views where org_id = org_v and offering_id is null) <> 2 then raise exception 'FAIL store views'; end if; checks := checks + 1;
  if exists (select 1 from public.store_views where offering_id = off_w) then raise exception 'FAIL cross-store view'; end if; checks := checks + 1;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  perform public.track_store_view(org_v);   -- own team doesn't count
  select views into n from public.store_views where org_id = org_v and offering_id is null; if n <> 2 then raise exception 'FAIL team visit counted'; end if; checks := checks + 1;
  -- 6. request a package → quote request to the store; own store refused; buyer sees it
  begin perform public.request_package(pk, org_v, null); ok := false; exception when others then ok := sqlerrm like '%own store%'; end;
  if not ok then raise exception 'FAIL own store request'; end if; checks := checks + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  rq := public.request_package(pk, org_b, 'Logo ready');
  if not exists (select 1 from public.quote_requests where id = rq and target_vendor_id = org_v and buyer_org_id = org_b and brief->>'description' like '%Cards × 1%') then raise exception 'FAIL request'; end if; checks := checks + 1;
  begin perform public.request_package(pk, org_w, null); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL request for a foreign workspace'; end if; checks := checks + 1;
  begin perform public.store_quality(org_v); select public.store_favorites_count(org_v) into n; ok := n is null; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL buyer reads favourites count'; end if; checks := checks + 1;
  -- 7. quality score for the owner
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  q := public.store_quality(org_v);
  if (q->>'score')::int not between 1 and 99 or not (q->'missing' ? 'logo') or (q->'missing' ? 'gallery') or (q->'missing' ? 'contact') then raise exception 'FAIL quality %', q; end if; checks := checks + 1;
  execute 'reset role';
  raise exception 'STORE MANAGER TESTS PASSED (% checks)', checks;
end $$;
