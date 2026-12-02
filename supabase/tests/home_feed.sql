-- Home feed honesty + favorites isolation. Always rolls back.
do $$
declare
  u_v uuid := gen_random_uuid(); u_p uuid := gen_random_uuid(); u_b uuid := gen_random_uuid(); u_x uuid := gen_random_uuid(); staff uuid := gen_random_uuid();
  org_v uuid; org_p uuid; org_b uuid; org_x uuid; app uuid; off uuid; off2 uuid; ci uuid; ord uuid; f jsonb; n int; ok boolean; checks int := 0;
  cat uuid; cfg jsonb := '{"pricing":{"mode":"fixed","unit":"piece","base_price":10000,"quantity":{"min":1,"max":5}}}';
begin
  update public.feature_flags set enabled = true where key in ('auth.signup_open', 'marketplace.orders');
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_v, 'hf-v@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_p, 'hf-p@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_b, 'hf-b@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_x, 'hf-x@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (staff, 'hf-s@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  update public.profiles set platform_role = 'admin' where id = staff;
  select id into cat from public.categories where slug = 'logo';
  execute 'set local role authenticated';

  -- approved vendor V in the north with two offerings; pending vendor P
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  org_v := (public.create_organization('HF Vendor', 'hf-vendor', '{graphic_designer}')).id;
  app := (public.submit_vendor_application(org_v, jsonb_build_object('legal_entity','exempt_dealer','legal_name','HF','tax_id','000000018','owner_name','V',
    'contact_email','v@v.co','contact_phone','0500000000','business_types','["graphic_designer"]'::jsonb,'category_ids', jsonb_build_array(cat),
    'service_areas', '["צפון"]'::jsonb, 'accept_terms', true))).id;
  perform set_config('request.jwt.claims', json_build_object('sub', u_p, 'role', 'authenticated')::text, true);
  org_p := (public.create_organization('HF Pending', 'hf-pending', '{graphic_designer}')).id;
  perform public.submit_vendor_application(org_p, jsonb_build_object('legal_entity','exempt_dealer','legal_name','HFP','tax_id','000000018','owner_name','P',
    'contact_email','p@p.co','contact_phone','0500000000','business_types','["graphic_designer"]'::jsonb,'category_ids', jsonb_build_array(cat),
    'service_areas', '["צפון","ארצי"]'::jsonb, 'accept_terms', true));
  perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
  perform public.review_vendor_application(app, 'approved', null);
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  insert into public.offerings(org_id, category_id, slug, title, config, created_by, status, fulfillment)
  values (org_v, cat, 'a', 'Logo A', cfg, u_v, 'published', '{"pickup":false,"shipping":false,"digital":true}') returning id into off;
  insert into public.offerings(org_id, category_id, slug, title, config, created_by, status, fulfillment)
  values (org_v, cat, 'b', 'Logo B draft', cfg, u_v, 'draft', '{"pickup":false,"shipping":false,"digital":true}') returning id into off2;

  -- anonymous visitor
  perform set_config('request.jwt.claims', '', true);
  execute 'set local role anon';
  f := public.home_feed(array['צפון']);
  if not exists (select 1 from jsonb_array_elements(f->'near') x where x->>'slug' = 'hf-vendor') then raise exception 'FAIL approved vendor not near'; end if;
  if exists (select 1 from jsonb_array_elements(f->'near') x where x->>'slug' = 'hf-pending') then raise exception 'FAIL pending vendor shown'; end if;
  if exists (select 1 from jsonb_array_elements(f->'digital') x where x->>'title' = 'Logo B draft') then raise exception 'FAIL draft offering shown'; end if;
  if not exists (select 1 from jsonb_array_elements(f->'digital') x where x->>'title' = 'Logo A') then raise exception 'FAIL digital offering missing'; end if;
  if exists (select 1 from jsonb_array_elements(f->'popular') x where x->>'title' = 'Logo A') then raise exception 'FAIL popular without orders'; end if;
  if exists (select 1 from jsonb_array_elements(f->'top_rated') x where x->>'slug' = 'hf-vendor') then raise exception 'FAIL top rated without reviews'; end if;
  if jsonb_array_length(public.home_feed('{}')->'near') <> 0 then raise exception 'FAIL near without a region'; end if;
  checks := checks + 7;

  -- a placed (not delivered) order doesn't make it popular; a completed one does
  execute 'reset role'; execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  org_b := (public.create_organization('HF Buyer', 'hf-buyer', '{customer}')).id;
  insert into public.cart_items(user_id, offering_id, selection, brief) values (u_b, off, '{"quantity":1}',
    '{"business_name":"B","industry":"food","goal":"new look","uses":["print"]}') returning id into ci;
  ord := (public.place_order(org_b, array[ci], 'digital', null, null))[1];
  if exists (select 1 from jsonb_array_elements(public.home_feed('{}')->'popular') x where x->>'title' = 'Logo A') then raise exception 'FAIL pending order counted'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  perform public.transition_order(ord, 'accepted'); perform public.transition_order(ord, 'in_production');
  perform public.transition_order(ord, 'ready'); perform public.transition_order(ord, 'delivered');
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  perform public.transition_order(ord, 'completed');
  if not exists (select 1 from jsonb_array_elements(public.home_feed('{}')->'popular') x where x->>'title' = 'Logo A') then raise exception 'FAIL completed order not counted'; end if;
  -- review: 5 stars → top rated; hidden → not counted
  perform public.leave_review(ord, 5, 'great');
  if not exists (select 1 from jsonb_array_elements(public.home_feed('{}')->'top_rated') x where x->>'slug' = 'hf-vendor' and (x->>'rating')::numeric = 5) then raise exception 'FAIL top rated missing'; end if;
  execute 'reset role';
  update public.reviews set hidden = true where order_id = ord;
  execute 'set local role authenticated';
  if exists (select 1 from jsonb_array_elements(public.home_feed('{}')->'top_rated') x where x->>'slug' = 'hf-vendor') then raise exception 'FAIL hidden review counted'; end if;
  checks := checks + 4;

  -- favorites: own rows only, only approved vendors
  insert into public.favorites(user_id, org_id) values (u_b, org_v);
  begin insert into public.favorites(user_id, org_id) values (u_b, org_p); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL favorite of unapproved vendor'; end if;
  begin insert into public.favorites(user_id, org_id) values (u_x, org_v); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL favorite for another user'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  select count(*) into n from public.favorites;
  if n <> 0 then raise exception 'FAIL foreign favorites visible'; end if;
  checks := checks + 3;

  raise exception 'HOME FEED TESTS PASSED (% checks)', checks;
end $$;
