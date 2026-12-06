-- Files inside the brief (M69): a draft file is the person's alone; an order line that lists it takes it over and the
-- business can then read it; a file someone else drafted can't be pulled into my order. Always rolls back.
do $$
declare
  u_v uuid := gen_random_uuid(); u_c uuid := gen_random_uuid(); u_x uuid := gen_random_uuid();
  org_v uuid; org_c uuid; org_x uuid; f1 uuid; f2 uuid; o1 uuid; n int; checks int := 0;
begin
  update public.feature_flags set enabled = true where key in ('auth.signup_open');
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_v, 'fv@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_c, 'fc@t.test', 'authenticated', 'authenticated', '{"full_name":"File Customer"}', '00000000-0000-0000-0000-000000000000'),
    (u_x, 'fx@t.test', 'authenticated', 'authenticated', '{"full_name":"Other Customer"}', '00000000-0000-0000-0000-000000000000');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select (public.create_organization('File Print', 'file-print', '{print_house}')).id into org_v;
  perform set_config('request.jwt.claims', json_build_object('sub', u_c, 'role', 'authenticated')::text, true);
  select (public.create_organization('File Customer', 'file-cust', '{customer}')).id into org_c;
  if not public.can_attach_file(org_c, 'draft', u_c) or public.can_attach_file(org_c, 'draft', u_x) then raise exception 'FAIL draft attach rules'; end if;
  checks := checks + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  select (public.create_organization('Other Customer', 'file-other', '{customer}')).id into org_x;
  execute 'reset role';
  insert into public.file_assets(org_id, entity_type, entity_id, path, name, mime, size, purpose, uploaded_by) values
    (org_c, 'draft', u_c, org_c || '/' || gen_random_uuid() || '-logo.png', 'logo.png', 'image/png', 100, 'reference', u_c) returning id into f1;
  insert into public.file_assets(org_id, entity_type, entity_id, path, name, mime, size, purpose, uploaded_by) values
    (org_x, 'draft', u_x, org_x || '/' || gen_random_uuid() || '-secret.pdf', 'secret.pdf', 'application/pdf', 100, 'reference', u_x) returning id into f2;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  if public.can_read_file(f1) then raise exception 'FAIL business reads a draft'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_c, 'role', 'authenticated')::text, true);
  if not public.can_read_file(f1) or public.can_read_file(f2) then raise exception 'FAIL draft read rules'; end if;
  checks := checks + 1;
  execute 'reset role';
  perform set_config('tunnel.internal', 'on', true);
  insert into public.orders(vendor_org_id, buyer_org_id, buyer_user_id, status, fulfillment, subtotal, vat_exempt, vat, total, commission_bps, commission, lead_days)
  values (org_v, org_c, u_c, 'pending_vendor', 'pickup', 1000, false, 180, 1180, 1000, 100, 3) returning id into o1;
  insert into public.order_items(order_id, category_id, title, price, selection, price_lines, lead_days, brief)
  values (o1, (select id from public.categories where slug = 'flyers'), 'Flyers', 1000, '{}', '[]', 3,
          jsonb_build_object('has_design', 'yes', '_files', jsonb_build_array(f1::text, f2::text, 'not-a-uuid')));
  perform set_config('tunnel.internal', 'off', true);
  if (select entity_type::text || entity_id::text from public.file_assets where id = f1) <> 'order' || o1::text then raise exception 'FAIL file not moved'; end if;
  if (select entity_type::text from public.file_assets where id = f2) <> 'draft' then raise exception 'FAIL someone else''s draft moved'; end if;
  checks := checks + 1;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  if not public.can_read_file(f1) or public.can_read_file(f2) then raise exception 'FAIL business read after order'; end if;
  select count(*) into n from public.file_assets where entity_type = 'order' and entity_id = o1; if n <> 1 then raise exception 'FAIL listing %', n; end if;
  execute 'reset role';
  checks := checks + 1;
  raise exception 'BRIEF FILES TESTS PASSED (% checks)', checks;
end $$;
