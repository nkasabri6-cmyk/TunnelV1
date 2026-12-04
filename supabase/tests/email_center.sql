-- Email & Communication Center: automations from real events, idempotency, preferences, essential vs marketing,
-- consent, suppressions, staff-only center, connection status guarded, versions and audit. Always rolls back.
do $$
declare
  u_v uuid := gen_random_uuid(); u_b uuid := gen_random_uuid(); staff uuid := gen_random_uuid(); support_u uuid := gen_random_uuid();
  org_v uuid; org_b uuid; ord uuid; ok boolean; checks int := 0; n int; id1 uuid; id2 uuid; v int;
begin
  update public.feature_flags set enabled = true where key = 'auth.signup_open';
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_v, 'v-mail@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_b, 'b-mail@t.test', 'authenticated', 'authenticated', '{"locale":"ar"}', '00000000-0000-0000-0000-000000000000'),
    (staff, 'staff-mail@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (support_u, 'support-mail@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  update public.profiles set platform_role = 'admin' where id = staff;
  update public.profiles set platform_role = 'support' where id = support_u;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select (public.create_organization('Print Mail', 'print-mail', '{print_house}')).id into org_v;
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  select (public.create_organization('Buyer Mail', 'buyer-mail', '{customer}')).id into org_b;
  execute 'reset role';

  -- 1. a real order creates the buyer's confirmation (in their language) and the vendor's alert; status changes follow
  insert into public.orders(buyer_org_id, buyer_user_id, vendor_org_id, status, fulfillment, subtotal, vat_exempt, vat, total, commission_bps, commission, lead_days)
  values (org_b, u_b, org_v, 'pending_vendor', 'pickup', 100000, false, 18000, 118000, 1000, 10000, 3) returning id into ord;
  if not exists (select 1 from public.email_outbox where template_key = 'order.received' and to_user = u_b and locale = 'ar' and status = 'queued') then raise exception 'FAIL order.received not queued in buyer locale'; end if; checks := checks + 1;
  if not exists (select 1 from public.email_outbox where template_key = 'business.new_order' and to_user = u_v) then raise exception 'FAIL vendor not alerted'; end if; checks := checks + 1;
  if not exists (select 1 from public.notifications where user_id = u_b and template_key = 'order.received' and link = '/orders/' || ord) then raise exception 'FAIL in-app notification missing'; end if; checks := checks + 1;
  update public.orders set status = 'accepted' where id = ord;
  update public.orders set status = 'accepted', buyer_note = 'x' where id = ord;   -- no status change → nothing new
  select count(*) into n from public.email_outbox where template_key = 'order.accepted' and to_user = u_b;
  if n <> 1 then raise exception 'FAIL order.accepted count %', n; end if; checks := checks + 1;
  update public.orders set status = 'ready' where id = ord;
  if not exists (select 1 from public.email_outbox where template_key = 'order.ready_pickup' and to_user = u_b) then raise exception 'FAIL pickup template'; end if; checks := checks + 1;

  -- 2. idempotency
  id1 := public.email_enqueue('order.delayed', u_b, '{"order_number":"1"}', 'test:dup', org_b);
  id2 := public.email_enqueue('order.delayed', u_b, '{"order_number":"1"}', 'test:dup', org_b);
  if id1 is null or id2 is not null then raise exception 'FAIL duplicate send'; end if; checks := checks + 1;

  -- 3. preferences: non-essential email off → no email (in-app still on); essential ignores the preference
  insert into public.notification_preferences values (u_b, 'orders', 'email', false, now()), (u_b, 'orders', 'in_app', false, now());
  if public.email_enqueue('order.preparing', u_b, '{}', 'test:pref1', org_b) is not null then raise exception 'FAIL email sent against preference'; end if; checks := checks + 1;
  if public.email_enqueue('order.shipped', u_b, '{}', 'test:pref2', org_b) is null then raise exception 'FAIL essential blocked by preference'; end if; checks := checks + 1;
  if exists (select 1 from public.notifications where user_id = u_b and template_key = 'order.shipped') then raise exception 'FAIL in-app against preference'; end if; checks := checks + 1;

  -- 4. marketing needs consent; disabled template sends nothing; suppressed address is not sent
  if public.email_enqueue('mkt.new_deals', u_b, '{}', 'test:mkt1') is not null then raise exception 'FAIL marketing without consent'; end if; checks := checks + 1;
  insert into public.marketing_consents(user_id, consent, source) values (u_b, true, 'settings');
  id1 := public.email_enqueue('mkt.new_deals', u_b, '{}', 'test:mkt2');
  if id1 is null or not (select marketing from public.email_outbox where id = id1) then raise exception 'FAIL marketing with consent'; end if; checks := checks + 1;
  if exists (select 1 from public.notifications where user_id = u_b and template_key = 'mkt.new_deals') then raise exception 'FAIL marketing in-app'; end if; checks := checks + 1;
  update public.email_templates set enabled = false where key = 'order.review_request';
  if public.email_enqueue('order.review_request', u_v, '{}', 'test:dis') is not null then raise exception 'FAIL disabled template sent'; end if; checks := checks + 1;
  insert into public.email_suppressions(email, reason) values ('v-mail@t.test', 'bounce');
  id1 := public.email_enqueue('order.received', u_v, '{}', 'test:supp');
  if (select status from public.email_outbox where id = id1) <> 'suppressed' then raise exception 'FAIL suppressed address queued'; end if; checks := checks + 1;

  -- 5. users: own notifications only, no outbox, no templates editing, no fake consent source; anon nothing
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select count(*) into n from public.email_outbox; if n <> 0 then raise exception 'FAIL user reads outbox'; end if; checks := checks + 1;
  select count(*) into n from public.notifications where user_id <> u_v; if n <> 0 then raise exception 'FAIL reads others notifications'; end if; checks := checks + 1;
  select count(*) into n from public.notifications; if n = 0 then raise exception 'FAIL vendor has no notifications'; end if; checks := checks + 1;
  update public.email_templates set enabled = false where key = 'order.ready';
  if not (select enabled from public.email_templates where key = 'order.ready') then raise exception 'FAIL user disabled template'; end if; checks := checks + 1;
  begin insert into public.marketing_consents(user_id, consent, source) values (u_v, true, 'admin'); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL fake consent source'; end if; checks := checks + 1;
  insert into public.marketing_consents(user_id, consent, source) values (u_v, true, 'settings');
  insert into public.notification_preferences(user_id, topic, channel, enabled) values (u_v, 'reviews', 'email', false);
  begin insert into public.notification_preferences(user_id, topic, channel, enabled) values (u_b, 'reviews', 'email', true); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL set someone else preference'; end if; checks := checks + 1;
  begin perform public.email_enqueue('order.received', u_v, '{}', 'x'); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL user can enqueue'; end if; checks := checks + 1;
  begin perform public.email_queue_test('order.received', 'he', '{}'); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL user test send'; end if; checks := checks + 1;
  begin insert into public.email_template_versions(template_key, locale, subject, heading, body, created_by) values ('order.ready', 'he', 'xx', 'xx', 'xx', u_v); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL user edits content'; end if; checks := checks + 1;
  update public.notifications set read_at = now() where user_id = u_v;
  if exists (select 1 from public.notifications where user_id = u_v and read_at is null) then raise exception 'FAIL mark read'; end if; checks := checks + 1;
  execute 'reset role';
  execute 'set local role anon';
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  begin select count(*) into n from public.email_templates; ok := n = 0; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL anon reads templates'; end if; checks := checks + 1;
  execute 'reset role';

  -- 6. staff: support reads but cannot edit; admin edits → next version + audit; essential cannot be switched off
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', support_u, 'role', 'authenticated')::text, true);
  select count(*) into n from public.email_outbox; if n = 0 then raise exception 'FAIL support cannot see history'; end if; checks := checks + 1;
  begin insert into public.email_template_versions(template_key, locale, subject, heading, body, created_by) values ('order.ready', 'he', 'xx', 'xx', 'xx', support_u); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL support edits content'; end if; checks := checks + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
  insert into public.email_template_versions(template_key, locale, subject, heading, body, created_by) values ('order.ready', 'he', 'ההזמנה מוכנה!', 'מוכן', 'גוף', staff) returning version into v;
  if v <> 2 then raise exception 'FAIL version number %', v; end if; checks := checks + 1;
  begin insert into public.email_template_versions(template_key, locale, subject, heading, body, created_by, source) values ('order.ready', 'he', 'xx', 'xx', 'xx', staff, 'default'); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL overwrite default'; end if; checks := checks + 1;
  begin update public.email_templates set enabled = false where key = 'order.received'; ok := false; exception when others then ok := sqlerrm like '%row-level security%'; end;
  if not ok or not (select enabled from public.email_templates where key = 'order.received') then raise exception 'FAIL essential disabled'; end if; checks := checks + 1;
  update public.email_templates set enabled = false where key = 'mkt.coupon';
  if (select enabled from public.email_templates where key = 'mkt.coupon') then raise exception 'FAIL disable optional'; end if; checks := checks + 1;
  id1 := public.email_queue_test('order.ready', 'he', '{"order_number":"T-1"}');
  if not (select is_test from public.email_outbox where id = id1) then raise exception 'FAIL test flag'; end if; checks := checks + 1;

  -- 7. connection status: the app cannot claim "connected", sending needs a real successful test
  begin update public.email_settings set status = 'connected'; ok := false; exception when others then ok := sqlerrm like '%connection test%'; end;
  if not ok then raise exception 'FAIL admin set connected'; end if; checks := checks + 1;
  begin update public.email_settings set sending_enabled = true; ok := false; exception when others then ok := sqlerrm like '%successful connection%'; end;
  if not ok then raise exception 'FAIL sending without connection'; end if; checks := checks + 1;
  update public.email_settings set domain = 'tunnel.co.il', rate_per_minute = 30;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  update public.email_settings set status = 'connected', last_test_at = now();   -- the server, after a real API test
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
  update public.email_settings set sending_enabled = true;
  update public.email_settings set domain = 'other.co.il';
  if (select status <> 'not_configured' or sending_enabled from public.email_settings) then raise exception 'FAIL domain change keeps connected'; end if; checks := checks + 1;
  select count(*) into n from public.audit_logs where action like 'email.%' and actor_id = staff;
  if n < 4 then raise exception 'FAIL audit %', n; end if; checks := checks + 1;
  -- retry of a failed message
  execute 'reset role';
  update public.email_outbox set status = 'failed' where id = id1;
  execute 'set local role authenticated';
  id2 := public.email_retry(id1);
  if id2 is null or (select status from public.email_outbox where id = id2) <> 'queued' then raise exception 'FAIL retry'; end if; checks := checks + 1;
  begin perform public.email_claim(10); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL staff can claim queue'; end if; checks := checks + 1;
  execute 'reset role';

  -- 8. dispatcher claim (service role): claims only due rows and increments attempts
  select count(*) into n from public.email_claim(5);
  if n <> 5 or exists (select 1 from public.email_outbox where status = 'sending' and attempts <> 1) then raise exception 'FAIL claim %', n; end if; checks := checks + 1;
  select public.email_block_demo() into n;
  if exists (select 1 from public.email_outbox where status = 'queued') then raise exception 'FAIL demo block'; end if; checks := checks + 1;

  -- scheduler (M34): without Vault secrets the tick never calls anything; clients cannot run it
  execute 'reset role';
  if public.email_dispatch_tick() is not null then raise exception 'FAIL tick without config'; end if;
  if has_function_privilege('authenticated', 'public.email_dispatch_tick()', 'execute') or has_function_privilege('anon', 'public.email_dispatch_tick()', 'execute') then raise exception 'FAIL tick grant'; end if;
  checks := checks + 2;
  raise exception 'EMAIL CENTER TESTS PASSED (% checks)', checks;
end $$;
