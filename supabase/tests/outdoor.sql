-- TUNNEL Outdoor (M25): public vs internal data, occupancy without double booking (static and screens),
-- period pricing, multi-company campaign → one order per company with 10% commission, accept/decline moves the
-- calendar, manual bookings/blocks, bulk update, import, issues, permissions. Always rolls back.
do $$
declare
  u_a uuid := gen_random_uuid(); u_b uuid := gen_random_uuid(); u_buy uuid := gen_random_uuid(); u_x uuid := gen_random_uuid(); staff uuid := gen_random_uuid();
  org_a uuid; org_b uuid; org_buy uuid; org_x uuid; cat uuid; app uuid; s1 uuid; s2 uuid; s3 uuid; camp uuid; camp2 uuid; ok boolean; checks int := 0;
  q jsonb; r jsonb; n int; d0 date := current_date + 20; o_a uuid; o_b uuid; tot int;
begin
  update public.feature_flags set enabled = true where key in ('auth.signup_open', 'marketplace.orders');
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_a, 'a-out@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_b, 'b-out@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_buy, 'buy-out@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_x, 'x-out@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (staff, 'staff-out@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  update public.profiles set platform_role = 'admin' where id = staff;
  select id into cat from public.categories where slug = 'billboards';
  execute 'set local role authenticated';

  -- two approved outdoor companies
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated')::text, true);
  select (public.create_organization('Boards A', 'boards-a-out', '{outdoor_media}')).id into org_a;
  select id into app from public.submit_vendor_application(org_a, jsonb_build_object('legal_entity','company','legal_name','Boards A','tax_id','000000018',
    'owner_name','A','contact_email','a@a.co','contact_phone','0501234567','business_types', jsonb_build_array('outdoor_media'),
    'category_ids', jsonb_build_array(cat),'accept_terms', true));
  perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
  perform public.review_vendor_application(app, 'approved', null);
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  select (public.create_organization('Screens B', 'screens-b-out', '{outdoor_media}')).id into org_b;
  select id into app from public.submit_vendor_application(org_b, jsonb_build_object('legal_entity','company','legal_name','Screens B','tax_id','000000026',
    'owner_name','B','contact_email','b@b.co','contact_phone','0501234567','business_types', jsonb_build_array('outdoor_media'),
    'category_ids', jsonb_build_array(cat),'accept_terms', true));
  perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
  perform public.review_vendor_application(app, 'approved', null);

  -- inventory
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated')::text, true);
  insert into public.outdoor_sites(org_id, code, name, type_key, city, lat, lng, price_week, price_month, min_days, print_fee, install_fee, status, monthly_cost, landowner, notes)
  values (org_a, 'HF-001', 'Haifa port road', 'billboard', 'Haifa', 32.81, 35.0, 200000, 700000, 14, 50000, 30000, 'active', 150000, 'Secret Owner', 'internal note')
  returning id into s1;
  insert into public.outdoor_sites(org_id, code, name, type_key, city, price_week, status) values (org_a, 'HF-002', 'Draft board', 'billboard', 'Haifa', 100000, 'draft') returning id into s3;
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  insert into public.outdoor_sites(org_id, code, name, type_key, city, price_week, slots, slot_seconds, status)
  values (org_b, 'TA-S1', 'Azrieli screen', 'digital_billboard', 'Tel Aviv', 300000, 2, 10, 'active') returning id into s2;
  -- another company cannot touch A's sites
  update public.outdoor_sites set price_week = 1 where id = s1;
  if (select price_week from public.outdoor_sites where id = s1) is not null then raise exception 'FAIL B sees A internal row'; end if;
  checks := checks + 1;

  -- public view: only active+listed, no internal columns
  execute 'reset role'; execute 'set local role anon';
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  select count(*) into n from public.outdoor_public_sites where id in (s1, s2, s3);
  if n <> 2 then raise exception 'FAIL public view count %', n; end if;
  if exists (select 1 from information_schema.columns where table_name = 'outdoor_public_sites' and column_name in ('monthly_cost', 'landowner', 'notes', 'permit_until')) then
    raise exception 'FAIL internal columns public'; end if;
  begin select count(*) into n from public.outdoor_sites; ok := n = 0; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL anon reads base table'; end if;
  if (select price_month from public.outdoor_public_sites where id = s2) <> round(300000 * 30.0 / 7) then raise exception 'FAIL derived monthly price'; end if;
  checks := checks + 4;

  -- pricing by period
  q := public.outdoor_quote(s1, d0, d0 + 6, false, false);
  if (q->>'ok')::boolean or q->>'error' <> 'min_days' then raise exception 'FAIL min days %', q; end if;
  q := public.outdoor_quote(s1, d0, d0 + 40, true, true);   -- 41 days = 1 month + 2 weeks
  if (q->>'space')::int <> 700000 + 2 * 200000 or (q->>'total')::int <> 1100000 + 80000 then raise exception 'FAIL quote %', q; end if;
  if (public.outdoor_quote(s1, current_date - 1, current_date + 20, false, false)->>'error') <> 'past' then raise exception 'FAIL past dates'; end if;
  if (public.outdoor_quote(s3, d0, d0 + 20, false, false)->>'ok')::boolean then raise exception 'FAIL quote on draft'; end if;
  checks := checks + 4;
  execute 'reset role'; execute 'set local role authenticated';

  -- multi-company campaign → two orders
  perform set_config('request.jwt.claims', json_build_object('sub', u_buy, 'role', 'authenticated')::text, true);
  select (public.create_organization('Buyer', 'buyer-out', '{customer}')).id into org_buy;
  camp := public.submit_outdoor_campaign(org_buy, 'Summer launch', 3000000, 'Brand launch',
    jsonb_build_array(jsonb_build_object('site_id', s1, 'starts', d0, 'ends', d0 + 40, 'print', true, 'install', true),
                      jsonb_build_object('site_id', s2, 'starts', d0, 'ends', d0 + 13)));
  select count(*) into n from public.orders where campaign_id = camp;
  if n <> 2 then raise exception 'FAIL orders per company %', n; end if;
  select id, total into o_a, tot from public.orders where campaign_id = camp and vendor_org_id = org_a;
  select id into o_b from public.orders where campaign_id = camp and vendor_org_id = org_b;
  if (select commission from public.orders where id = o_a) <> 118000 then raise exception 'FAIL 10%% commission %', (select commission from public.orders where id = o_a); end if;
  if tot <> round(1180000 * 1.18) then raise exception 'FAIL VAT %', tot; end if;
  if (select status from public.outdoor_bookings where order_id = o_a) <> 'held' then raise exception 'FAIL held booking'; end if;
  checks := checks + 4;

  -- the static board cannot be booked twice; the 2-slot screen takes a second advertiser, not a third
  begin perform public.submit_outdoor_campaign(org_buy, 'Again', null, null, jsonb_build_array(jsonb_build_object('site_id', s1, 'starts', d0 + 10, 'ends', d0 + 30)));
    ok := false; exception when others then ok := sqlerrm like '%unavailable%'; end;
  if not ok then raise exception 'FAIL double booking static'; end if;
  if exists (select 1 from public.outdoor_campaigns where name = 'Again') then raise exception 'FAIL partial campaign kept'; end if;
  camp2 := public.submit_outdoor_campaign(org_buy, 'Screen 2', null, null, jsonb_build_array(jsonb_build_object('site_id', s2, 'starts', d0 + 7, 'ends', d0 + 20)));
  begin perform public.submit_outdoor_campaign(org_buy, 'Screen 3', null, null, jsonb_build_array(jsonb_build_object('site_id', s2, 'starts', d0 + 10, 'ends', d0 + 23)));
    ok := false; exception when others then ok := sqlerrm like '%unavailable%'; end;
  if not ok then raise exception 'FAIL screen capacity'; end if;
  checks := checks + 4;

  -- public calendar shows free slots without names
  select free into n from public.outdoor_calendar(s2, d0 + 8, 1);
  if n <> 0 then raise exception 'FAIL calendar free %', n; end if;
  if (select free from public.outdoor_free_sites(array[s1], d0 + 50, d0 + 60)) is not true then raise exception 'FAIL free later'; end if;
  if (select free from public.outdoor_free_sites(array[s1], d0, d0 + 3)) is not false then raise exception 'FAIL busy now'; end if;
  checks := checks + 3;

  -- buyer cannot see company internals; another buyer cannot see the campaign
  select count(*) into n from public.outdoor_bookings; if n <> 0 then raise exception 'FAIL buyer reads bookings'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  select (public.create_organization('Xavier', 'x-out', '{customer}')).id into org_x;
  select count(*) into n from public.outdoor_campaigns where id = camp; if n <> 0 then raise exception 'FAIL stranger sees campaign'; end if;
  begin perform public.submit_outdoor_campaign(org_buy, 'Not mine', null, null, jsonb_build_array(jsonb_build_object('site_id', s1, 'starts', d0 + 60, 'ends', d0 + 80)));
    ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL order for another workspace'; end if;
  checks := checks + 3;

  -- company A accepts → confirmed; company B declines → released, slot free again
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated')::text, true);
  perform public.transition_order(o_a, 'accepted', null);
  if (select status from public.outdoor_bookings where order_id = o_a) <> 'confirmed' then raise exception 'FAIL confirm on accept'; end if;
  select count(*) into n from public.outdoor_campaigns where id = camp; if n <> 1 then raise exception 'FAIL vendor sees campaign'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  perform public.transition_order(o_b, 'declined', 'Screen under repair');
  if (select status from public.outdoor_bookings where order_id = o_b) <> 'cancelled' then raise exception 'FAIL release on decline'; end if;
  select free into n from public.outdoor_calendar(s2, d0 + 8, 1);
  if n <> 1 then raise exception 'FAIL freed slot %', n; end if;
  checks := checks + 4;

  -- manual bookings and blocks; taken dates reported, not double booked; B cannot block A
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated')::text, true);
  insert into public.outdoor_sites(org_id, code, name, type_key, city, price_week, status) values (org_a, 'HF-003', 'Carmel', 'billboard', 'Haifa', 150000, 'active');
  r := public.outdoor_add_booking(array[s1, (select id from public.outdoor_sites where code = 'HF-003')], d0 + 5, d0 + 12, 'manual', 'Offline client', null);
  if (r->>'added')::int <> 1 or r->'taken' <> '["HF-001"]'::jsonb then raise exception 'FAIL manual booking %', r; end if;
  if (select client_name from public.outdoor_bookings where kind = 'manual' limit 1) <> 'Offline client' then raise exception 'FAIL client name'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  begin perform public.outdoor_add_booking(array[s1], d0 + 100, d0 + 110, 'block', null, null); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL cross-company block'; end if;
  begin perform public.outdoor_bulk_update(array[s1], 10, null, null, null); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL cross-company bulk'; end if;
  checks := checks + 4;

  -- bulk update and import
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated')::text, true);
  n := public.outdoor_bulk_update(array[s1], 10, null, false, null);
  if (select price_week from public.outdoor_sites where id = s1) <> 220000 or (select listed from public.outdoor_sites where id = s1) then raise exception 'FAIL bulk'; end if;
  r := public.outdoor_import(org_a, jsonb_build_array(
    jsonb_build_object('code', 'HF-003', 'name', 'Carmel renamed', 'city', 'Haifa', 'price_week', 160000, 'status', 'active'),
    jsonb_build_object('code', 'NZ-010', 'name', 'Nazareth entrance', 'city', 'Nazareth', 'type', 'mega', 'price_week', 250000, 'lat', 32.7, 'lng', 35.3),
    jsonb_build_object('code', 'BAD', 'name', 'Bad type', 'city', 'Haifa', 'type', 'zeppelin', 'price_week', 1000)));
  if (r->>'inserted')::int <> 1 or (r->>'updated')::int <> 1 or jsonb_array_length(r->'errors') <> 1 then raise exception 'FAIL import %', r; end if;
  if (select name from public.outdoor_sites where org_id = org_a and code = 'HF-003') <> 'Carmel renamed' then raise exception 'FAIL import update'; end if;
  checks := checks + 3;

  -- issues: members report; other companies cannot
  insert into public.outdoor_issues(org_id, site_id, kind, title, created_by) values (org_a, s1, 'lighting', 'Lights off', u_a);
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  begin insert into public.outdoor_issues(org_id, site_id, kind, title, created_by) values (org_a, s1, 'damage', 'x', u_b); ok := false;
  exception when others then ok := true; end;
  if not ok then raise exception 'FAIL foreign issue'; end if;
  select count(*) into n from public.outdoor_issues; if n <> 0 then raise exception 'FAIL foreign issue read'; end if;
  checks := checks + 2;

  -- staff sees everything for oversight
  perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
  select count(*) into n from public.outdoor_sites where org_id in (org_a, org_b); if n < 4 then raise exception 'FAIL staff oversight %', n; end if;
  checks := checks + 1;

  raise exception 'OUTDOOR TESTS PASSED (% checks)', checks;
end $$;
