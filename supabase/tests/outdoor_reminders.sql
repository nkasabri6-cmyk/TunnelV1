-- Outdoor reminders (M49): artwork / starts soon / ends soon to the customer, late installation to the company,
-- once per order, following each company's on/off and day settings; only the company's managers change them and
-- only the scheduler runs them. Always rolls back.
do $$
declare
  u_a uuid := gen_random_uuid(); u_buy uuid := gen_random_uuid(); staff uuid := gen_random_uuid();
  org_a uuid; org_buy uuid; cat uuid; app uuid; s1 uuid; camp uuid; o uuid; n int; ok boolean; checks int := 0;
  d0 date := current_date + 5;
begin
  update public.feature_flags set enabled = true where key in ('auth.signup_open', 'marketplace.orders');
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_a, 'a-rem@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_buy, 'buy-rem@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (staff, 'staff-rem@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  update public.profiles set platform_role = 'admin' where id = staff;
  select id into cat from public.categories where slug = 'billboards';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated')::text, true);
  select (public.create_organization('Boards R', 'boards-rem', '{outdoor_media}')).id into org_a;
  select id into app from public.submit_vendor_application(org_a, jsonb_build_object('legal_entity','company','legal_name','Boards R','tax_id','000000018',
    'owner_name','A','contact_email','a@a.co','contact_phone','0501234567','business_types', jsonb_build_array('outdoor_media'),
    'category_ids', jsonb_build_array(cat),'accept_terms', true));
  perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
  perform public.review_vendor_application(app, 'approved', null);
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated')::text, true);
  insert into public.outdoor_sites(org_id, code, name, type_key, city, price_week, status) values (org_a, 'RM-1', 'Main road', 'billboard', 'Haifa', 200000, 'active') returning id into s1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_buy, 'role', 'authenticated')::text, true);
  select (public.create_organization('Buyer R', 'buyer-rem', '{customer}')).id into org_buy;
  camp := public.submit_outdoor_campaign(org_buy, 'Spring sale', null, null, jsonb_build_array(jsonb_build_object('site_id', s1, 'starts', d0, 'ends', d0 + 40)));
  select id into o from public.orders where campaign_id = camp;
  -- not accepted yet → nothing
  execute 'reset role';
  perform public.outdoor_reminders_run(current_date);
  if exists (select 1 from public.email_outbox where dedupe_key like 'outdoor.artwork_reminder:%' and payload->>'order_id' = o::text) then raise exception 'FAIL reminder before accept'; end if;
  checks := checks + 1;

  -- the company accepts; customer can't change the company's settings; only the scheduler runs reminders
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated')::text, true);
  perform public.transition_order(o, 'accepted', null);
  perform set_config('request.jwt.claims', json_build_object('sub', u_buy, 'role', 'authenticated')::text, true);
  begin perform public.set_outdoor_reminders(org_a, false, 7, 3, 14, true); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL customer changes settings'; end if;
  begin perform public.outdoor_reminders_run(current_date); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL authenticated runs reminders'; end if;
  checks := checks + 2;

  -- 5 days before start, no file → artwork reminder (once)
  execute 'reset role';
  n := public.outdoor_reminders_run(current_date);
  if not exists (select 1 from public.email_outbox where dedupe_key = 'outdoor.artwork_reminder:' || o and to_user = u_buy) then raise exception 'FAIL artwork reminder'; end if;
  if exists (select 1 from public.email_outbox where dedupe_key = 'outdoor.starts_soon:' || o) then raise exception 'FAIL starts too early'; end if;
  if exists (select 1 from public.notifications where user_id = u_buy and template_key = 'outdoor.artwork_reminder') is not true then raise exception 'FAIL in-app reminder'; end if;
  n := public.outdoor_reminders_run(current_date);
  if n <> 0 then raise exception 'FAIL dedupe %', n; end if;
  checks := checks + 4;

  -- the company switches reminders off → nothing on the start window; back on with 3 days → starts soon
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated')::text, true);
  perform public.set_outdoor_reminders(org_a, false, 7, 3, 14, true);
  execute 'reset role';
  perform public.outdoor_reminders_run(d0 - 2);
  if exists (select 1 from public.email_outbox where dedupe_key = 'outdoor.starts_soon:' || o) then raise exception 'FAIL sent while off'; end if;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated')::text, true);
  perform public.set_outdoor_reminders(org_a, true, 7, 3, 14, true);
  execute 'reset role';
  perform public.outdoor_reminders_run(d0 - 2);
  if not exists (select 1 from public.email_outbox where dedupe_key = 'outdoor.starts_soon:' || o) then raise exception 'FAIL starts soon'; end if;
  checks := checks + 2;

  -- start date passed and still only accepted → late installation alert to the company's order managers
  perform public.outdoor_reminders_run(d0 + 1);
  if not exists (select 1 from public.email_outbox where dedupe_key like 'outdoor.late_install:' || o || '%' and to_user = u_a) then raise exception 'FAIL late install'; end if;
  if exists (select 1 from public.email_outbox where dedupe_key like 'outdoor.late_install:%' and to_user = u_buy) then raise exception 'FAIL late alert to customer'; end if;
  checks := checks + 2;

  -- 10 days before the end → ends soon with the days left
  perform public.outdoor_reminders_run(d0 + 30);
  if (select payload->>'days_left' from public.email_outbox where dedupe_key = 'outdoor.ends_soon:' || o) <> '10' then raise exception 'FAIL ends soon'; end if;
  -- after the end → nothing new
  n := public.outdoor_reminders_run(d0 + 41);
  if n <> 0 then raise exception 'FAIL after end %', n; end if;
  checks := checks + 2;

  raise exception 'OUTDOOR REMINDERS TESTS PASSED (% checks)', checks;
end $$;
