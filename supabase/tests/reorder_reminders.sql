-- Repeat-order reminders (M59): the business sees its own customers due to reorder; others see nothing; the daily run
-- emails only customers who agreed to marketing, once per last order, and never before the date. Always rolls back.
do $$
declare
  u_v uuid := gen_random_uuid(); u_x uuid := gen_random_uuid(); u_c uuid := gen_random_uuid(); u_n uuid := gen_random_uuid();
  org_v uuid; org_x uuid; org_c uuid; org_n uuid; cat uuid; off uuid; o1 uuid; o2 uuid; r record; checks int := 0;
  cfg jsonb := '{"pricing":{"mode":"fixed","unit":"piece","base_price":5000,"quantity":{"min":1,"max":10,"step":1}},"options":[],"rules":[]}';
begin
  update public.feature_flags set enabled = true where key in ('auth.signup_open');
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_v, 'rv@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_x, 'rx@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_c, 'rc@t.test', 'authenticated', 'authenticated', '{"full_name":"Consenting Customer"}', '00000000-0000-0000-0000-000000000000'),
    (u_n, 'rn@t.test', 'authenticated', 'authenticated', '{"full_name":"Quiet Customer"}', '00000000-0000-0000-0000-000000000000');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select (public.create_organization('Re Print', 're-print', '{print_house}')).id into org_v;
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  select (public.create_organization('Other Re', 'other-re', '{print_house}')).id into org_x;
  perform set_config('request.jwt.claims', json_build_object('sub', u_c, 'role', 'authenticated')::text, true);
  select (public.create_organization('Consenting Customer', 'rc-org', '{customer}')).id into org_c;
  perform set_config('request.jwt.claims', json_build_object('sub', u_n, 'role', 'authenticated')::text, true);
  select (public.create_organization('Quiet Customer', 'rn-org', '{customer}')).id into org_n;
  execute 'reset role';
  perform set_config('tunnel.internal', 'on', true);
  update public.organizations set vendor_status = 'approved' where id = org_v;
  perform set_config('tunnel.internal', 'off', true);
  insert into public.offerings(org_id, category_id, kind, status, slug, title, config, published_at, reorder_days)
  values (org_v, (select id from public.categories where slug = 'flyers') , 'physical', 'published', 're-cards', 'Re cards', cfg, now(), 30) returning id into off;
  perform set_config('tunnel.internal', 'on', true);
  select id into cat from public.categories where slug = 'flyers';
  insert into public.orders(vendor_org_id, buyer_org_id, buyer_user_id, status, created_at, fulfillment, subtotal, vat_exempt, vat, total, commission_bps, commission, lead_days)
  values (org_v, org_c, u_c, 'completed', now() - interval '40 days', 'pickup', 5000, false, 900, 5900, 1000, 500, 3) returning id into o1;
  insert into public.orders(vendor_org_id, buyer_org_id, buyer_user_id, status, created_at, fulfillment, subtotal, vat_exempt, vat, total, commission_bps, commission, lead_days)
  values (org_v, org_n, u_n, 'delivered', now() - interval '35 days', 'pickup', 5000, false, 900, 5900, 1000, 500, 3) returning id into o2;
  insert into public.order_items(order_id, offering_id, category_id, title, price, selection, price_lines, lead_days)
  values (o1, off, cat, 'Re cards', 5000, '{}', '[]', 3), (o2, off, cat, 'Re cards', 5000, '{}', '[]', 3);
  perform set_config('tunnel.internal', 'off', true);
  insert into public.marketing_consents(user_id, consent) values (u_c, true) on conflict (user_id) do update set consent = true;

  -- business view
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  if (select count(*) from public.store_reorder_due(org_v)) <> 2 then raise exception 'FAIL business sees 2 due'; end if;
  if not exists (select 1 from public.store_reorder_due(org_v) where customer = 'Consenting Customer') then raise exception 'FAIL names'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  if exists (select 1 from public.store_reorder_due(org_v)) then raise exception 'FAIL other business sees due list'; end if;
  begin perform public.reorder_reminders_run(now()); raise exception 'FAIL user runs scheduler'; exception when insufficient_privilege then null; end;
  execute 'reset role';
  checks := checks + 4;

  -- run: only the consenting customer, once
  perform public.reorder_reminders_run(now());
  if (select count(*) from public.email_outbox where template_key = 'mkt.reorder' and to_user = u_c) <> 1 then raise exception 'FAIL consenting reminded'; end if;
  if exists (select 1 from public.email_outbox where template_key = 'mkt.reorder' and to_user = u_n) then raise exception 'FAIL no consent'; end if;
  perform public.reorder_reminders_run(now() + interval '1 day');
  if (select count(*) from public.email_outbox where template_key = 'mkt.reorder' and to_user = u_c) <> 1 then raise exception 'FAIL twice'; end if;
  if (select payload->>'link' from public.email_outbox where template_key = 'mkt.reorder' and to_user = u_c) <> '/v/re-print/re-cards' then raise exception 'FAIL link'; end if;
  checks := checks + 4;

  -- not due yet: product days moved to 60 → a new customer order 40 days ago is not reminded
  delete from public.reorder_reminders; delete from public.email_outbox where template_key = 'mkt.reorder';
  update public.offerings set reorder_days = 60 where id = off;
  perform public.reorder_reminders_run(now());
  if exists (select 1 from public.email_outbox where template_key = 'mkt.reorder') then raise exception 'FAIL before due'; end if;
  checks := checks + 1;

  raise exception 'REORDER REMINDERS TESTS PASSED (% checks)', checks;
end $$;
