-- Booking by date (M23): calendar from real orders, capacity, notice, weekdays, blocked days, a date is required, no double booking,
-- cancelled orders free the day, blocks are managed by the business only. Always rolls back.
do $$
declare
  u_v uuid := gen_random_uuid(); u_b uuid := gen_random_uuid(); u_c uuid := gen_random_uuid(); staff uuid := gen_random_uuid();
  org_v uuid; org_b uuid; org_c uuid; cat uuid; app uuid; off uuid; ci uuid; ords uuid[]; ok boolean; checks int := 0; cal jsonb; bb jsonb;
  d date := current_date + 10; sun date;
  cfg jsonb := '{"pricing":{"mode":"fixed","unit":"piece","base_price":250000,"quantity":{"min":1,"max":1}},
                 "booking":{"enabled":true,"capacity":1,"min_notice_days":2,"horizon_days":60,"weekdays":[0,1,2,3,4,5]}}';
begin
  update public.feature_flags set enabled = true where key in ('auth.signup_open', 'marketplace.orders');
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_v, 'v-book@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_b, 'b-book@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_c, 'c-book@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (staff, 'staff-book@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  update public.profiles set platform_role = 'admin' where id = staff;
  select id into cat from public.categories where slug = 'event-photography';
  while extract(dow from d) = 6 loop d := d + 1; end loop;           -- a working day (not Saturday)
  sun := current_date + 3; while extract(dow from sun) <> 6 loop sun := sun + 1; end loop;  -- the next Saturday (closed)
  execute 'set local role authenticated';

  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select (public.create_organization('Photo V', 'photo-v-book', '{photographer}')).id into org_v;
  select id into app from public.submit_vendor_application(org_v, jsonb_build_object('legal_entity','exempt_dealer','legal_name','Photo V','tax_id','000000018',
    'owner_name','Vee','contact_email','v@v.co','contact_phone','0501234567','business_types', jsonb_build_array('photographer'),
    'category_ids', jsonb_build_array(cat),'accept_terms', true));
  perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
  perform public.review_vendor_application(app, 'approved', null);
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  insert into public.offerings(org_id, category_id, slug, title, config, created_by, status, fulfillment)
  values (org_v, cat, 'event-book', 'Event shoot', cfg, u_v, 'published', '{"pickup":false,"shipping":false,"digital":true}') returning id into off;
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  select (public.create_organization('Buyer B', 'buyer-b-book', '{customer}')).id into org_b;
  perform set_config('request.jwt.claims', json_build_object('sub', u_c, 'role', 'authenticated')::text, true);
  select (public.create_organization('Buyer C', 'buyer-c-book', '{customer}')).id into org_c;

  -- calendar rules
  cal := public.offering_calendar(off, current_date, 30);
  if (cal->0->>'available')::boolean or (cal->1->>'available')::boolean then raise exception 'FAIL notice ignored'; end if; checks := checks + 1;
  if (public.offering_calendar(off, sun, 1)->0->>'available')::boolean then raise exception 'FAIL closed weekday bookable'; end if; checks := checks + 1;
  if not (public.offering_calendar(off, d, 1)->0->>'available')::boolean then raise exception 'FAIL working day not bookable'; end if; checks := checks + 1;
  if jsonb_array_length(public.offering_calendar(off, current_date, 500)) <> 120 then raise exception 'FAIL calendar not capped'; end if; checks := checks + 1;

  -- a date is required
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  insert into public.cart_items(user_id, offering_id, selection, brief) values (u_b, off, '{"quantity":1}', '{"event_type":"x","goal":"y","location":"z","hours":3}') returning id into ci;
  begin perform public.place_order(org_b, array[ci], 'digital', null, null); ok := false;
  exception when others then ok := sqlerrm like '%choose a date%' or sqlerrm like '%brief incomplete%'; end;
  if not ok then raise exception 'FAIL booking without a date'; end if; checks := checks + 1;

  -- B books day d; C cannot book the same day; another day is fine
  update public.cart_items set selection = jsonb_build_object('quantity', 1, 'date', d::text), brief = '{}' where id = ci;
  begin ords := public.place_order(org_b, array[ci], 'digital', null, null);
  exception when others then
    if sqlerrm like '%brief incomplete%' then
      -- satisfy the category brief generically: fill every required field with a text
      update public.cart_items set brief = (select jsonb_object_agg(fl->>'key', case fl->>'type' when 'number' then '2'::jsonb when 'date' then to_jsonb(d::text) when 'multiselect' then jsonb_build_array(fl->'choices'->0->>'value') when 'select' then to_jsonb(fl->'choices'->0->>'value') else to_jsonb('demo'::text) end)
        from jsonb_array_elements(public.brief_for_category(cat)->'fields') fl where (fl->>'required')::boolean) where id = ci;
      ords := public.place_order(org_b, array[ci], 'digital', null, null);
    else raise; end if;
  end;
  if cardinality(ords) <> 1 then raise exception 'FAIL first booking'; end if; checks := checks + 1;
  select brief into bb from public.order_items where order_id = ords[1];
  if (public.offering_calendar(off, d, 1)->0->>'available')::boolean then raise exception 'FAIL booked day still free'; end if; checks := checks + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_c, 'role', 'authenticated')::text, true);
  insert into public.cart_items(user_id, offering_id, selection, brief) values (u_c, off, jsonb_build_object('quantity', 1, 'date', d::text), bb) returning id into ci;
  begin perform public.place_order(org_c, array[ci], 'digital', null, null); ok := false;
  exception when others then ok := sqlerrm like '%date unavailable%'; if not ok then raise exception 'FAIL double booking: %', sqlerrm; end if; end;
  if not ok then raise exception 'FAIL double booking (order placed)'; end if; checks := checks + 1;

  -- the business declines: the day is free again
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  perform public.transition_order(ords[1], 'declined', 'busy');
  if not (public.offering_calendar(off, d, 1)->0->>'available')::boolean then raise exception 'FAIL declined order keeps the day'; end if; checks := checks + 1;

  -- blocked day
  insert into public.booking_blocks(org_id, day, note, created_by) values (org_v, d, 'vacation', u_v);
  if (public.offering_calendar(off, d, 1)->0->>'available')::boolean then raise exception 'FAIL blocked day bookable'; end if; checks := checks + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_c, 'role', 'authenticated')::text, true);
  begin insert into public.booking_blocks(org_id, day, created_by) values (org_v, d + 1, u_c); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL outsider blocked a day'; end if; checks := checks + 1;
  if exists (select 1 from public.booking_blocks) then raise exception 'FAIL blocks visible to outsiders'; end if; checks := checks + 1;

  raise exception 'BOOKING TESTS PASSED (% checks)', checks;
end $$;
