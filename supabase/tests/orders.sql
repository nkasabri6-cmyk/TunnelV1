-- Orders, briefs, quotes: full lifecycle + isolation. Always rolls back.
do $$
declare
  u_v uuid := gen_random_uuid(); u_w uuid := gen_random_uuid(); u_b uuid := gen_random_uuid(); u_c uuid := gen_random_uuid();
  u_d uuid := gen_random_uuid(); staff uuid := gen_random_uuid();
  org_v uuid; org_w uuid; org_b uuid; org_c uuid; cat_cards uuid; cat_logo uuid; off uuid; ci uuid; ci2 uuid; ord uuid; ords uuid[];
  app uuid; rfq uuid; q_w uuid; ord2 uuid; n int; ok boolean; checks int := 0; o public.orders; tok text;
  cfg jsonb := '{"pricing":{"mode":"configurable","unit":"piece","setup_fee":2500,"tiers":[{"min_qty":100,"unit_price":40}],"quantity":{"min":100,"max":1000,"step":50}},
                 "options":[{"key":"paper","type":"select","required":true,"label":{"he":"נייר"},"choices":[{"value":"350g","label":{"he":"350"}}]}]}';
begin
  update public.feature_flags set enabled = true where key = 'auth.signup_open'; -- test users (rolled back)
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_v, 'vendor-v@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_w, 'vendor-w@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_b, 'buyer-b@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_c, 'other-c@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_d, 'designer-d@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (staff, 'staff2@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  update public.profiles set platform_role = 'admin' where id = staff;
  select id into cat_cards from public.categories where slug = 'business-cards';
  select id into cat_logo from public.categories where slug = 'logo';
  execute 'set local role authenticated';

  -- vendor V (print, licensed dealer) approved with a published offering
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select (public.create_organization('Print V', 'print-v', '{print_house}')).id into org_v;
  select id into app from public.submit_vendor_application(org_v, jsonb_build_object('legal_entity','licensed_dealer','legal_name','Print V','tax_id','123456782',
    'owner_name','Vee','contact_email','v@v.co','contact_phone','0501234567','business_types', jsonb_build_array('print_house'),
    'category_ids', jsonb_build_array(cat_cards),'accept_terms', true));
  perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
  perform public.review_vendor_application(app, 'approved', null);
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  insert into public.offerings(org_id, category_id, slug, title, config, created_by, status, fulfillment, shipping_fee)
  values (org_v, cat_cards, 'cards', 'כרטיסים', cfg, u_v, 'published', '{"pickup":true,"shipping":true,"digital":false}', 3000) returning id into off;

  -- vendor W (designer, exempt dealer) approved for logo
  perform set_config('request.jwt.claims', json_build_object('sub', u_w, 'role', 'authenticated')::text, true);
  select (public.create_organization('Design W', 'design-w', '{graphic_designer}')).id into org_w;
  select id into app from public.submit_vendor_application(org_w, jsonb_build_object('legal_entity','exempt_dealer','legal_name','Design W','tax_id','000000018',
    'owner_name','Wee','contact_email','w@w.co','contact_phone','0501234567','business_types', jsonb_build_array('graphic_designer'),
    'category_ids', jsonb_build_array(cat_logo),'accept_terms', true));
  perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
  perform public.review_vendor_application(app, 'approved', null);

  -- buyer B, other C
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  select (public.create_organization('Cafe B', 'cafe-b', '{customer}')).id into org_b;
  perform set_config('request.jwt.claims', json_build_object('sub', u_c, 'role', 'authenticated')::text, true);
  select (public.create_organization('Other C', 'other-c', '{customer}')).id into org_c;

  -- B adds to cart; ordering closed by default
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  insert into public.cart_items(user_id, offering_id, selection) values (u_b, off, '{"quantity":250,"options":{"paper":"350g"}}') returning id into ci;
  begin perform public.place_order(org_b, array[ci], 'pickup', null, null); ok := false;
  exception when others then ok := sqlerrm like '%not open%'; end;
  if not ok then raise exception 'FAIL ordering open without flag'; end if;
  checks := checks + 1;

  execute 'reset role';
  update public.feature_flags set enabled = true where key = 'marketplace.orders';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);

  -- C cannot see or use B's cart
  perform set_config('request.jwt.claims', json_build_object('sub', u_c, 'role', 'authenticated')::text, true);
  select count(*) into n from public.cart_items;
  if n <> 0 then raise exception 'FAIL foreign cart visible'; end if;
  begin perform public.place_order(org_c, array[ci], 'pickup', null, null); ok := false;
  exception when others then ok := sqlerrm like '%cart is empty%'; end;
  if not ok then raise exception 'FAIL foreign cart orderable'; end if;
  checks := checks + 2;

  -- brief is required (print template: has_design)
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  begin perform public.place_order(org_b, array[ci], 'pickup', null, null); ok := false;
  exception when others then ok := sqlerrm like '%brief incomplete%'; end;
  if not ok then raise exception 'FAIL brief not enforced'; end if;
  update public.cart_items set brief = '{"has_design":"maybe"}' where id = ci;
  begin perform public.place_order(org_b, array[ci], 'pickup', null, null); ok := false;
  exception when others then ok := sqlerrm like '%brief incomplete%'; end;
  if not ok then raise exception 'FAIL invalid brief choice accepted'; end if;
  checks := checks + 2;

  -- tampered selection rejected by server pricing
  update public.cart_items set brief = '{"has_design":"yes"}', selection = '{"quantity":120,"options":{"paper":"350g"}}' where id = ci;
  begin perform public.place_order(org_b, array[ci], 'pickup', null, null); ok := false;
  exception when others then ok := sqlerrm like '%price unavailable%'; end;
  if not ok then raise exception 'FAIL invalid selection priced'; end if;
  -- shipping without address rejected
  update public.cart_items set selection = '{"quantity":250,"options":{"paper":"350g"}}' where id = ci;
  begin perform public.place_order(org_b, array[ci], 'shipping', '{}', null); ok := false;
  exception when others then ok := sqlerrm like '%address required%'; end;
  if not ok then raise exception 'FAIL shipping without address'; end if;
  checks := checks + 2;

  -- valid order: 250 cards = 12,500 + 30 shipping; VAT 18%; commission 10% of subtotal only
  ords := public.place_order(org_b, array[ci], 'shipping', '{"city":"נצרת","street":"פאולוס השישי 1"}', 'תודה');
  ord := ords[1];
  select * into o from public.orders where id = ord;
  if o.subtotal <> 12500 or o.shipping <> 3000 or o.vat <> 2790 or o.total <> 18290 or o.commission <> 1250 or o.commission_bps <> 1000 then
    raise exception 'FAIL order money %', row_to_json(o);
  end if;
  if exists (select 1 from public.cart_items where id = ci) then raise exception 'FAIL cart not emptied'; end if;
  if (select count(*) from public.order_items where order_id = ord) <> 1 then raise exception 'FAIL items'; end if;
  checks := checks + 3;

  -- buyer cannot accept own order; outsiders can't see it
  begin perform public.transition_order(ord, 'accepted', null); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL buyer accepted'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_c, 'role', 'authenticated')::text, true);
  select count(*) into n from public.orders where id = ord;
  if n <> 0 then raise exception 'FAIL outsider sees order'; end if;
  select count(*) into n from public.order_items where order_id = ord;
  if n <> 0 then raise exception 'FAIL outsider sees items'; end if;
  begin perform public.add_order_note(ord, 'hi'); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL outsider note'; end if;
  checks := checks + 4;

  -- vendor designer without orders permissions can't see it
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select token into tok from public.invite_member(org_v, 'designer-d@t.test', (select id from public.org_roles where org_id = org_v and key = 'designer'));
  perform set_config('request.jwt.claims', json_build_object('sub', u_d, 'role', 'authenticated')::text, true);
  perform public.accept_invitation(tok);
  select count(*) into n from public.orders where id = ord;
  if n <> 0 then raise exception 'FAIL designer sees order money'; end if;
  checks := checks + 1;

  -- vendor flow
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  begin perform public.transition_order(ord, 'delivered', null); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL skipped states'; end if;
  perform public.transition_order(ord, 'accepted', null);
  perform public.transition_order(ord, 'in_production', null);
  perform public.transition_order(ord, 'ready', null);
  perform public.transition_order(ord, 'shipped', 'נשלח עם שליח');
  perform public.add_order_note(ord, 'מספר מעקב 123');
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  perform public.transition_order(ord, 'completed', null);
  if (select status from public.orders where id = ord) <> 'completed' then raise exception 'FAIL lifecycle'; end if;
  if (select count(*) from public.order_events where order_id = ord) <> 7 then raise exception 'FAIL events %', (select count(*) from public.order_events where order_id = ord); end if;
  if (select from_status from public.order_events where order_id = ord and to_status = 'completed') <> 'shipped' then raise exception 'FAIL from_status'; end if;
  checks := checks + 4;

  -- decline needs a note
  insert into public.cart_items(user_id, offering_id, selection, brief) values (u_b, off, '{"quantity":100,"options":{"paper":"350g"}}', '{"has_design":"yes"}') returning id into ci2;
  ord2 := (public.place_order(org_b, array[ci2], 'pickup', null, null))[1];
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  begin perform public.transition_order(ord2, 'declined', ''); ok := false; exception when others then ok := sqlerrm like '%note is required%'; end;
  if not ok then raise exception 'FAIL decline without note'; end if;
  perform public.transition_order(ord2, 'declined', 'אין מלאי נייר');
  checks := checks + 1;

  -- vendor can't order from itself
  insert into public.cart_items(user_id, offering_id, selection, brief) values (u_v, off, '{"quantity":100,"options":{"paper":"350g"}}', '{"has_design":"yes"}') returning id into ci2;
  begin perform public.place_order(org_v, array[ci2], 'pickup', null, null); ok := false; exception when others then ok := sqlerrm like '%own workspace%'; end;
  if not ok then raise exception 'FAIL self order'; end if;
  checks := checks + 1;

  -- RFQ: open request for a logo; brief enforced
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  begin perform public.create_quote_request(org_b, cat_logo, null, null, 'לוגו לבית קפה', '{}', null, null, null); ok := false;
  exception when others then ok := sqlerrm like '%brief incomplete%'; end;
  if not ok then raise exception 'FAIL rfq brief'; end if;
  rfq := public.create_quote_request(org_b, cat_logo, null, null, 'לוגו לבית קפה',
    '{"business_name":"Cafe B","industry":"קפה","goal":"מיתוג חדש","uses":["print","signage"]}', 150000, 400000, null);
  checks := checks + 1;

  -- V (approved for cards only) can't see or quote; W (logo) can
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select count(*) into n from public.quote_requests where id = rfq;
  if n <> 0 then raise exception 'FAIL wrong-category vendor sees rfq'; end if;
  begin perform public.submit_quote(rfq, org_v, 100000, 7, 'לוגו', 2, true, null, current_date + 14); ok := false;
  exception when others then ok := sqlerrm like '%cannot quote%'; end;
  if not ok then raise exception 'FAIL wrong-category quote'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_w, 'role', 'authenticated')::text, true);
  select count(*) into n from public.quote_requests where id = rfq;
  if n <> 1 then raise exception 'FAIL right vendor cannot see rfq'; end if;
  q_w := public.submit_quote(rfq, org_w, 220000, 10, '3 כיווני עיצוב, קבצים פתוחים', 3, true, 'שימוש מלא', current_date + 14);
  checks := checks + 3;

  -- C can't see the RFQ or its quotes; B sees quote; accept creates order with exempt VAT and 10% commission
  perform set_config('request.jwt.claims', json_build_object('sub', u_c, 'role', 'authenticated')::text, true);
  select count(*) into n from public.quotes where request_id = rfq;
  if n <> 0 then raise exception 'FAIL outsider sees quotes'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.quotes where request_id = rfq;
  if n <> 1 then raise exception 'FAIL buyer cannot see quote'; end if;
  ord := public.accept_quote(q_w, 'digital', null, null);
  select * into o from public.orders where id = ord;
  if o.subtotal <> 220000 or o.vat <> 0 or o.total <> 220000 or o.commission <> 22000 or o.source <> 'quote' then raise exception 'FAIL quote order %', row_to_json(o); end if;
  if (select status from public.quote_requests where id = rfq) <> 'awarded' then raise exception 'FAIL rfq status'; end if;
  begin perform public.accept_quote(q_w, 'digital', null, null); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL double accept'; end if;
  checks := checks + 4;

  execute 'reset role';
  -- every order item keeps a snapshot of option labels and brief questions as they were when ordered
  execute 'reset role';
  if not exists (select 1 from public.order_items i where i.offering_id = off) then raise exception 'FAIL no product order items to check'; end if;
  if exists (select 1 from public.order_items i where i.offering_id = off
             and (jsonb_array_length(i.spec_snapshot -> 'options') = 0 or i.spec_snapshot -> 'brief_fields' is null)) then
    raise exception 'FAIL order item snapshot missing';
  end if;
  update public.offerings set config = jsonb_set(config, '{options,0,label,he}', '"שונה"') where id = off;
  if exists (select 1 from public.order_items where offering_id = off and spec_snapshot #>> '{options,0,label,he}' = 'שונה') then
    raise exception 'FAIL snapshot changed with the product';
  end if;
  checks := checks + 2;
  raise exception 'ORDERS TESTS PASSED (% checks)', checks;
end $$;
