-- Abandoned carts (M58): one reminder after a day, respecting the "cart" preference; a new item allows another;
-- nothing for fresh or very old carts; the business sees counts for its own products only, never who. Always rolls back.
do $$
declare
  u_v uuid := gen_random_uuid(); u_v2 uuid := gen_random_uuid(); u_c uuid := gen_random_uuid(); u_d uuid := gen_random_uuid(); u_e uuid := gen_random_uuid();
  org_v uuid; org_v2 uuid; off uuid; n int; r record; checks int := 0;
  cfg jsonb := '{"pricing":{"mode":"fixed","unit":"piece","base_price":5000,"quantity":{"min":1,"max":10,"step":1}},"options":[],"rules":[]}';
begin
  update public.feature_flags set enabled = true where key in ('auth.signup_open');
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_v, 'cv@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_v2, 'cv2@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_c, 'cc@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_d, 'cd@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_e, 'ce@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select (public.create_organization('Cart Print', 'cart-print', '{print_house}')).id into org_v;
  perform set_config('request.jwt.claims', json_build_object('sub', u_v2, 'role', 'authenticated')::text, true);
  select (public.create_organization('Other Print', 'other-print', '{print_house}')).id into org_v2;
  execute 'reset role';
  perform set_config('tunnel.internal', 'on', true);
  update public.organizations set vendor_status = 'approved' where id = org_v;
  perform set_config('tunnel.internal', 'off', true);
  insert into public.offerings(org_id, category_id, kind, status, slug, title, config, published_at)
  values (org_v, (select id from public.categories where slug = 'flyers'), 'physical', 'published', 'cart-flyers', 'Cart flyers', cfg, now()) returning id into off;
  -- c: 2 days old (→ reminder); d: 2 hours (fresh → no); e: 20 days (too old → no)
  insert into public.cart_items(user_id, offering_id, selection, created_at) values
    (u_c, off, '{"quantity":1}', now() - interval '2 days'), (u_c, off, '{"quantity":2}', now() - interval '30 hours'),
    (u_d, off, '{"quantity":1}', now() - interval '2 hours'), (u_e, off, '{"quantity":1}', now() - interval '20 days');

  -- other carts may exist in the database: check our three people only
  n := public.cart_reminders_run(now());
  if n < 1 or (select count(*) from public.cart_reminders where user_id in (u_c, u_d, u_e)) <> 1 then raise exception 'FAIL first run'; end if;
  if (select count(*) from public.email_outbox where template_key = 'order.cart_abandoned' and to_user = u_c) <> 1 then raise exception 'FAIL email for c'; end if;
  if (select payload->>'items_count' from public.email_outbox where template_key = 'order.cart_abandoned' and to_user = u_c) <> '2' then raise exception 'FAIL count'; end if;
  if not exists (select 1 from public.notifications where user_id = u_c and template_key = 'order.cart_abandoned' and link = '/cart') then raise exception 'FAIL in-app'; end if;
  if exists (select 1 from public.email_outbox where template_key = 'order.cart_abandoned' and to_user in (u_d, u_e)) then raise exception 'FAIL fresh/old carts'; end if;
  checks := checks + 5;

  -- a day later: d's cart is now idle (reminded), c's same cart is not reminded again
  perform public.cart_reminders_run(now() + interval '1 day');
  if (select count(*) from public.email_outbox where template_key = 'order.cart_abandoned' and to_user = u_d) <> 1 then raise exception 'FAIL day 2 d'; end if;
  if exists (select 1 from public.cart_reminders where user_id = u_e) then raise exception 'FAIL day 2 e'; end if;
  if (select count(*) from public.email_outbox where template_key = 'order.cart_abandoned' and to_user = u_c) <> 1 then raise exception 'FAIL repeat for c'; end if;
  -- c adds an item; once that waits a day → one more reminder
  insert into public.cart_items(user_id, offering_id, selection, created_at) values (u_c, off, '{"quantity":3}', now());
  perform public.cart_reminders_run(now() + interval '25 hours');
  if (select count(*) from public.email_outbox where template_key = 'order.cart_abandoned' and to_user = u_c) <> 2 then raise exception 'FAIL second reminder for c'; end if;
  checks := checks + 4;

  -- turned off "cart" emails → in-app only stays per preference; email not queued
  delete from public.cart_reminders; delete from public.email_outbox where template_key = 'order.cart_abandoned';
  insert into public.notification_preferences(user_id, topic, channel, enabled) values (u_c, 'cart', 'email', false);
  perform public.cart_reminders_run(now() + interval '26 hours');
  if exists (select 1 from public.email_outbox where template_key = 'order.cart_abandoned' and to_user = u_c) then raise exception 'FAIL preference ignored'; end if;
  checks := checks + 1;

  -- the business: counts for its products, no customer ids; another business sees nothing; the scheduler function is not callable
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select * into r from public.store_open_carts(org_v);
  if r.offering_id <> off or r.carts <> 2 then raise exception 'FAIL business counts % %', r.offering_id, r.carts; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_v2, 'role', 'authenticated')::text, true);
  if exists (select 1 from public.store_open_carts(org_v)) then raise exception 'FAIL other business sees carts'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_c, 'role', 'authenticated')::text, true);
  begin perform public.cart_reminders_run(now()); raise exception 'FAIL customer runs scheduler'; exception when insufficient_privilege then null; end;
  if exists (select 1 from public.cart_reminders where user_id <> u_c) then raise exception 'FAIL sees others reminders'; end if;
  checks := checks + 4;

  raise exception 'ABANDONED CARTS TESTS PASSED (% checks)', checks;
end $$;
