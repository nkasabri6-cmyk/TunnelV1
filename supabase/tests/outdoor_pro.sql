-- TUNNEL Outdoor, complete (M26): pricing rules, proposals with alternatives, photo review before the customer
-- sees it, landowners/contracts/permits/rent, screen groundwork. Always rolls back.
do $$
declare
  u_a uuid := gen_random_uuid(); u_buy uuid := gen_random_uuid(); u_x uuid := gen_random_uuid(); staff uuid := gen_random_uuid(); u_crew uuid := gen_random_uuid();
  org_a uuid; org_buy uuid; org_x uuid; cat uuid; app uuid; s1 uuid; s2 uuid; s3 uuid; camp uuid; prop uuid; o uuid; ok boolean; checks int := 0;
  q jsonb; n int; d0 date := current_date + 30; f uuid; lo uuid; ct uuid; items uuid[]; v int;
begin
  update public.feature_flags set enabled = true where key in ('auth.signup_open', 'marketplace.orders');
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_a, 'a-pro@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_buy, 'buy-pro@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_x, 'x-pro@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_crew, 'crew-pro@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (staff, 'staff-pro@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  update public.profiles set platform_role = 'admin' where id = staff;
  select id into cat from public.categories where slug = 'billboards';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated')::text, true);
  select (public.create_organization('Boards Pro', 'boards-pro', '{outdoor_media}')).id into org_a;
  select id into app from public.submit_vendor_application(org_a, jsonb_build_object('legal_entity','company','legal_name','Boards Pro','tax_id','000000018',
    'owner_name','A','contact_email','a@a.co','contact_phone','0501234567','business_types', jsonb_build_array('outdoor_media'),
    'category_ids', jsonb_build_array(cat),'accept_terms', true));
  perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
  perform public.review_vendor_application(app, 'approved', null);
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated')::text, true);
  insert into public.outdoor_sites(org_id, code, name, type_key, city, price_week, price_month, min_days, status)
  values (org_a, 'P-1', 'One', 'billboard', 'Haifa', 100000, 400000, 7, 'active') returning id into s1;
  insert into public.outdoor_sites(org_id, code, name, type_key, city, price_week, min_days, status)
  values (org_a, 'P-2', 'Two', 'billboard', 'Haifa', 100000, 7, 'active') returning id into s2;
  insert into public.outdoor_sites(org_id, code, name, type_key, city, price_week, min_days, status)
  values (org_a, 'P-3', 'Three', 'mega', 'Nazareth', 200000, 7, 'active') returning id into s3;

  -- ---- pricing rules
  q := public.outdoor_quote(s1, d0, d0 + 13, false, false);
  if (q->>'space')::int <> 200000 then raise exception 'FAIL base %', q; end if;
  insert into public.outdoor_price_rules(org_id, name, kind, percent, starts, ends) values (org_a, 'Holiday', 'holiday', 50, d0 + 7, d0 + 13);   -- half the days +50% → +25%
  insert into public.outdoor_price_rules(org_id, name, kind, percent, min_days) values (org_a, '2 weeks', 'duration', -10, 14);
  insert into public.outdoor_price_rules(org_id, name, kind, percent, min_sites) values (org_a, '3+ sites', 'volume', -5, 3);
  insert into public.outdoor_price_rules(org_id, name, kind, percent, min_sites, city) values (org_a, 'Nazareth only', 'volume', -50, 2, 'Nazareth');
  q := public.outdoor_quote(s1, d0, d0 + 13, false, false, 1);
  if (q->>'space')::int <> 200000 - 20000 + 50000 then raise exception 'FAIL season+duration %', q; end if;
  q := public.outdoor_quote(s1, d0, d0 + 13, false, false, 3);
  if (q->>'space')::int <> 200000 - 20000 + 50000 - 10000 then raise exception 'FAIL volume %', q; end if;
  if jsonb_array_length(jsonb_path_query_array(q, '$.lines[*] ? (@.key == "rule")')) <> 3 then raise exception 'FAIL rule lines %', q; end if;
  q := public.outdoor_quote(s3, d0 + 20, d0 + 26, false, false, 2);
  if (q->>'space')::int <> 100000 then raise exception 'FAIL city-scoped rule %', q; end if;
  begin insert into public.outdoor_price_rules(org_id, name, kind, percent) values (org_a, 'Bad', 'season', 10); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL season without dates'; end if;
  checks := checks + 5;
  execute 'reset role'; execute 'set local role anon';
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  select count(*) into n from public.outdoor_public_rules where org_id = org_a;
  if n <> 4 then raise exception 'FAIL public rules %', n; end if;
  checks := checks + 1;
  execute 'reset role'; execute 'set local role authenticated';

  -- ---- order mode prices with volume
  perform set_config('request.jwt.claims', json_build_object('sub', u_buy, 'role', 'authenticated')::text, true);
  select (public.create_organization('Buyer Pro', 'buyer-pro', '{customer}')).id into org_buy;
  camp := public.submit_outdoor_campaign(org_buy, 'Three sites', null, null, jsonb_build_array(
    jsonb_build_object('site_id', s1, 'starts', d0, 'ends', d0 + 13), jsonb_build_object('site_id', s2, 'starts', d0, 'ends', d0 + 13),
    jsonb_build_object('site_id', s3, 'starts', d0 + 40, 'ends', d0 + 46)));
  select id, subtotal into o, v from public.orders where campaign_id = camp;
  -- s1: 220000; s2: 200000 -20000 +50000 -10000 = 220000; s3: 200000 -10000 (3+ volume) -100000 (Nazareth 2+, better min_sites? both apply; best min_sites is 3) …
  if (select count(*) from public.order_items where order_id = o) <> 3 then raise exception 'FAIL items'; end if;
  if v <> (select sum(price) from public.order_items where order_id = o) then raise exception 'FAIL subtotal'; end if;
  if (select price from public.order_items where order_id = o and (selection->>'site_id')::uuid = s1) <> 220000 then raise exception 'FAIL volume in order'; end if;
  checks := checks + 3;
  begin perform public.submit_outdoor_campaign(org_buy, 'Dup', null, null, jsonb_build_array(jsonb_build_object('site_id', s3, 'starts', d0 + 60, 'ends', d0 + 66), jsonb_build_object('site_id', s3, 'starts', d0 + 70, 'ends', d0 + 76)));
    ok := false; exception when others then ok := sqlerrm like '%duplicate site%'; end;
  if not ok then raise exception 'FAIL duplicate site in one campaign'; end if;
  checks := checks + 1;

  -- ---- proposals: request (nothing held), company answers with a discount and an alternative, customer accepts part
  camp := public.submit_outdoor_campaign(org_buy, 'Proposal please', 500000, 'Need options', jsonb_build_array(
    jsonb_build_object('site_id', s3, 'starts', d0 + 80, 'ends', d0 + 93)), 'quote');
  select id into prop from public.outdoor_proposals where campaign_id = camp;
  if (select status from public.outdoor_proposals where id = prop) <> 'requested' then raise exception 'FAIL requested'; end if;
  if exists (select 1 from public.outdoor_bookings where campaign_id = camp) then raise exception 'FAIL quote holds dates'; end if;
  if exists (select 1 from public.orders where campaign_id = camp) then raise exception 'FAIL quote creates order'; end if;
  begin perform public.outdoor_send_proposal(prop, jsonb_build_array(jsonb_build_object('site_id', s3, 'starts', d0 + 80, 'ends', d0 + 93, 'price', 1)), d0, null);
    ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL buyer answers own proposal'; end if;
  checks := checks + 4;
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  select (public.create_organization('Other X', 'other-x-pro', '{customer}')).id into org_x;
  select count(*) into n from public.outdoor_proposals where id = prop; if n <> 0 then raise exception 'FAIL stranger sees proposal'; end if;
  checks := checks + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated')::text, true);
  select count(*) into n from public.outdoor_campaigns where id = camp; if n <> 1 then raise exception 'FAIL company sees requested campaign'; end if;
  begin perform public.outdoor_send_proposal(prop, jsonb_build_array(jsonb_build_object('site_id', s3, 'starts', d0 + 80, 'ends', d0 + 93, 'price', 99999999)), current_date + 14, null);
    ok := false; exception when others then ok := sqlerrm like '%invalid price%'; end;
  if not ok then raise exception 'FAIL absurd price'; end if;
  perform public.outdoor_send_proposal(prop, jsonb_build_array(
    jsonb_build_object('site_id', s3, 'starts', d0 + 80, 'ends', d0 + 93, 'price', 300000),
    jsonb_build_object('site_id', s1, 'starts', d0 + 80, 'ends', d0 + 93, 'price', 150000, 'alternative', true, 'replaces', s3, 'note', 'Cheaper, Haifa')),
    current_date + 14, 'Two options');
  if (select status from public.outdoor_proposals where id = prop) <> 'sent' then raise exception 'FAIL sent'; end if;
  if (select list_price from public.outdoor_proposal_items where proposal_id = prop and site_id = s3) <= 300000 then raise exception 'FAIL list price kept for comparison'; end if;
  checks := checks + 4;
  -- someone books the alternative's dates meanwhile → accepting it fails; accepting the other works
  perform public.outdoor_add_booking(array[s1], d0 + 85, d0 + 88, 'manual', 'walk-in', null);
  perform set_config('request.jwt.claims', json_build_object('sub', u_buy, 'role', 'authenticated')::text, true);
  select array_agg(id) into items from public.outdoor_proposal_items where proposal_id = prop and alternative;
  begin perform public.outdoor_accept_proposal(prop, items); ok := false; exception when others then ok := sqlerrm like '%unavailable%'; end;
  if not ok then raise exception 'FAIL accept taken dates'; end if;
  select array_agg(id) into items from public.outdoor_proposal_items where proposal_id = prop and not alternative;
  o := public.outdoor_accept_proposal(prop, items);
  if (select status from public.orders where id = o) <> 'accepted' or (select subtotal from public.orders where id = o) <> 300000 then raise exception 'FAIL accepted order'; end if;
  if (select commission from public.orders where id = o) <> 30000 then raise exception 'FAIL commission on offered price'; end if;
  if (select status from public.outdoor_bookings where order_id = o) <> 'confirmed' then raise exception 'FAIL confirmed booking'; end if;
  begin perform public.outdoor_accept_proposal(prop, items); ok := false; exception when others then ok := sqlerrm like '%not open%'; end;
  if not ok then raise exception 'FAIL accept twice'; end if;
  checks := checks + 5;

  -- ---- installation photo: pending → hidden from the customer → approved → visible
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated')::text, true);
  execute 'reset role';   -- files are registered by register_file() after the storage upload; here we insert the row directly
  insert into public.file_assets(org_id, entity_type, entity_id, path, name, mime, size, purpose, uploaded_by)
  values (org_a, 'order', o, org_a || '/' || gen_random_uuid() || '-pop.jpg', 'pop.jpg', 'image/jpeg', 1000, 'evidence', u_a) returning id into f;
  execute 'set local role authenticated';
  if (select status from public.outdoor_pop_photos where file_id = f) <> 'pending' then raise exception 'FAIL pending photo'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_buy, 'role', 'authenticated')::text, true);
  select count(*) into n from public.file_assets where id = f; if n <> 0 then raise exception 'FAIL customer sees unreviewed photo'; end if;
  begin perform public.outdoor_review_photo(f, true, null, null, null); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL customer approves'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated')::text, true);
  begin perform public.outdoor_review_photo(f, true, s1, 'installed', null); ok := false; exception when others then ok := sqlerrm like '%not in this order%'; end;
  if not ok then raise exception 'FAIL site outside order'; end if;
  begin perform public.outdoor_review_photo(f, false, null, null, ''); ok := false; exception when others then ok := sqlerrm like '%note%'; end;
  if not ok then raise exception 'FAIL reject without note'; end if;
  perform public.outdoor_review_photo(f, true, s3, 'installed', null);
  perform set_config('request.jwt.claims', json_build_object('sub', u_buy, 'role', 'authenticated')::text, true);
  select count(*) into n from public.file_assets where id = f; if n <> 1 then raise exception 'FAIL approved photo hidden'; end if;
  select count(*) into n from public.outdoor_pop_photos where file_id = f and site_id = s3; if n <> 1 then raise exception 'FAIL customer reads approved pop'; end if;
  checks := checks + 6;

  -- ---- landowners, contracts, permits, rent schedule; installers can't see money
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated')::text, true);
  insert into public.outdoor_landowners(org_id, name, kind, phone) values (org_a, 'Owner Ltd', 'company', '050-1234567') returning id into lo;
  insert into public.outdoor_contracts(org_id, landowner_id, site_id, starts, ends, rent, period) values (org_a, lo, s1, current_date, current_date + 364, 150000, 'quarterly') returning id into ct;
  n := public.outdoor_rent_schedule(ct); n := public.outdoor_rent_schedule(ct);
  if (select count(*) from public.outdoor_rent_payments where contract_id = ct) <> 4 then raise exception 'FAIL quarterly schedule idempotent'; end if;
  insert into public.outdoor_permits(org_id, site_id, authority, expires) values (org_a, s1, 'Haifa municipality', current_date + 45);
  update public.outdoor_rent_payments set status = 'paid', paid_at = current_date, reference = 'T-1' where contract_id = ct and due = current_date;
  checks := checks + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  begin insert into public.outdoor_contracts(org_id, landowner_id, site_id, starts, ends, rent) values (org_x, lo, s1, current_date, current_date + 10, 1); ok := false;
  exception when others then ok := true; end;
  if not ok then raise exception 'FAIL contract on foreign site'; end if;
  select count(*) into n from public.outdoor_landowners; if n <> 0 then raise exception 'FAIL stranger sees landowners'; end if;
  checks := checks + 2;
  execute 'reset role';
  insert into public.memberships(org_id, user_id, role_id) select org_a, u_crew, id from public.org_roles where org_id = org_a and key = 'installer';
  if not found then raise exception 'FAIL installer role missing'; end if;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_crew, 'role', 'authenticated')::text, true);
  select count(*) into n from public.outdoor_rent_payments; if n <> 0 then raise exception 'FAIL installer sees rent'; end if;
  select count(*) into n from public.outdoor_sites where org_id = org_a; if n <> 3 then raise exception 'FAIL installer sees sites'; end if;
  checks := checks + 2;

  -- ---- screens: never "connected" from the app; manual plays are never verified
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated')::text, true);
  begin insert into public.outdoor_screen_integrations(org_id, provider, status) values (org_a, 'broadsign', 'connected'); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL connected without a test'; end if;
  insert into public.outdoor_screen_integrations(org_id, provider, endpoint) values (org_a, 'broadsign', 'https://api.example.test');
  begin update public.outdoor_screen_integrations set status = 'connected' where org_id = org_a; ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL set connected'; end if;
  begin insert into public.outdoor_play_reports(org_id, site_id, order_id, day, plays, verified) values (org_a, s3, o, current_date, 100, true); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL manual verified plays'; end if;
  insert into public.outdoor_play_reports(org_id, site_id, order_id, day, plays) values (org_a, s3, o, current_date, 480);
  checks := checks + 3;

  raise exception 'OUTDOOR PRO TESTS PASSED (% checks)', checks;
end $$;
