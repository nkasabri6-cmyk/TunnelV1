-- Print-file check (M55): only the uploader records the check of their own print file (once); both sides see it,
-- strangers don't; only the business asks for a fixed file, with a note, and the customer is told. Always rolls back.
do $$
declare
  u_b uuid := gen_random_uuid(); u_v uuid := gen_random_uuid(); u_x uuid := gen_random_uuid(); u_s uuid := gen_random_uuid(); f_ev uuid;
  org_b uuid; org_v uuid; org_x uuid; ord uuid; f1 uuid; f_ref uuid; n int; ok boolean; checks int := 0;
begin
  update public.feature_flags set enabled = true where key = 'auth.signup_open';
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_b, 'b-pf@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_v, 'v-pf@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_x, 'x-pf@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_s, 's-pf@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  update public.profiles set platform_role = 'admin' where id = u_s;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select (public.create_organization('Print V', 'print-v-pf', '{print_house}')).id into org_v;
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  select (public.create_organization('Other X', 'other-x-pf', '{customer}')).id into org_x;
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  select (public.create_organization('Cafe B', 'cafe-b-pf', '{customer}')).id into org_b;
  execute 'reset role';
  insert into public.orders(buyer_org_id, buyer_user_id, vendor_org_id, status, fulfillment, subtotal, vat_exempt, vat, total, commission_bps, commission, lead_days)
  values (org_b, u_b, org_v, 'accepted', 'pickup', 100000, false, 18000, 118000, 1000, 10000, 3) returning id into ord;
  execute 'set local role authenticated';

  -- 1. the customer uploads a print file and records its check; a reference file can't carry a check
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  f1 := public.register_file(org_b, 'order', ord, org_b::text || '/' || gen_random_uuid()::text || '-cards.pdf', 'cards.pdf', 'application/pdf', 5000, 'print_file');
  f_ref := public.register_file(org_b, 'order', ord, org_b::text || '/' || gen_random_uuid()::text || '-ref.png', 'ref.png', 'image/png', 500, 'reference');
  perform public.record_preflight(f1, 'warn', '{"checks":[{"key":"bleed","status":"warn"}]}');
  perform public.record_preflight(f1, 'ok', '{"checks":[]}');
  if (select summary from public.file_preflight where file_id = f1) <> 'warn' then raise exception 'FAIL recorded once'; end if;
  begin perform public.record_preflight(f_ref, 'ok', '{}'); ok := false; exception when others then ok := sqlerrm = 'forbidden'; end;
  if not ok then raise exception 'FAIL check on a reference file'; end if;
  checks := checks + 2;

  -- 2. the business sees it but can't write it; a stranger sees nothing
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select count(*) into n from public.file_preflight where file_id = f1; if n <> 1 then raise exception 'FAIL business sees check'; end if;
  begin perform public.record_preflight(f1, 'ok', '{}'); ok := false; exception when others then ok := sqlerrm = 'forbidden'; end;
  if not ok then raise exception 'FAIL business writes check'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  select count(*) into n from public.file_preflight; if n <> 0 then raise exception 'FAIL check leaks'; end if;
  -- TUNNEL staff see the order but not the parties' files — only dispute evidence
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  f_ev := public.register_file(org_b, 'order', ord, org_b::text || '/' || gen_random_uuid()::text || '-photo.jpg', 'photo.jpg', 'image/jpeg', 500, 'evidence');
  perform set_config('request.jwt.claims', json_build_object('sub', u_s, 'role', 'authenticated')::text, true);
  if not public.can_see_order(ord) then raise exception 'FAIL staff sees order'; end if;
  if public.can_read_file(f1) or exists (select 1 from public.file_assets where id = f1) then raise exception 'FAIL staff reads print file'; end if;
  if not public.can_read_file(f_ev) then raise exception 'FAIL staff reads evidence'; end if;
  checks := checks + 6;

  -- 3. asking for a fixed file: business only, with a note; the customer gets an order event and a message
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  begin perform public.request_file_fix(f1, 'please fix'); ok := false; exception when others then ok := sqlerrm = 'forbidden'; end;
  if not ok then raise exception 'FAIL customer requests fix'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  begin perform public.request_file_fix(f1, ''); ok := false; exception when others then ok := sqlerrm = 'note required'; end;
  if not ok then raise exception 'FAIL note required'; end if;
  perform public.request_file_fix(f1, 'Add 3 mm bleed on every side');
  execute 'reset role';
  if not exists (select 1 from public.order_events where order_id = ord and note like 'file:fix_requested:cards.pdf%3 mm bleed%') then raise exception 'FAIL event'; end if;
  if not exists (select 1 from public.notifications where user_id = u_b and template_key = 'order.changed') then raise exception 'FAIL customer told'; end if;
  checks := checks + 4;

  raise exception 'PREFLIGHT TESTS PASSED (% checks)', checks;
end $$;
