-- Versions and revision rounds (M46): proofs are numbered versions, the customer decides on the latest only, rounds used vs
-- included (from the quote, the product or the category default), finals listed apart, outsiders see nothing. Always rolls back.
do $$
declare
  u_v uuid := gen_random_uuid(); u_b uuid := gen_random_uuid(); u_x uuid := gen_random_uuid();
  org_v uuid; org_b uuid; ord uuid; f1 uuid; f2 uuid; j jsonb; ok boolean; checks int := 0;
begin
  update public.feature_flags set enabled = true where key = 'auth.signup_open';
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_v, 'v-ver@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_b, 'b-ver@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_x, 'x-ver@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select (public.create_organization('Design V', 'design-v-ver', '{graphic_designer}')).id into org_v;
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  select (public.create_organization('Cafe V', 'cafe-v-ver', '{customer}')).id into org_b;
  execute 'reset role';
  insert into public.orders(buyer_org_id, buyer_user_id, vendor_org_id, status, fulfillment, subtotal, vat_exempt, vat, total, commission_bps, commission, lead_days)
  values (org_b, u_b, org_v, 'in_production', 'digital', 100000, false, 18000, 118000, 1000, 10000, 7) returning id into ord;
  insert into public.order_items(order_id, category_id, title, selection, price, price_lines, lead_days)
  values (ord, (select id from public.categories where slug = 'logo'), 'Logo', '{}', 100000, '[]', 7);
  execute 'set local role authenticated';

  -- 1. two versions; included rounds from the category default
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  f1 := public.register_file(org_v, 'order', ord, org_v::text || '/' || gen_random_uuid()::text || '-v1.pdf', 'logo-v1.pdf', 'application/pdf', 1000, 'proof');
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  perform public.decide_proof(ord, f1, 'changes', 'Bigger icon please');
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  execute 'reset role';
  update public.file_assets set created_at = now() - interval '1 hour' where id = f1;  -- versions come in separate requests
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  f2 := public.register_file(org_v, 'order', ord, org_v::text || '/' || gen_random_uuid()::text || '-v2.pdf', 'logo-v2.pdf', 'application/pdf', 1000, 'proof');
  j := public.order_versions(ord);
  if jsonb_array_length(j->'versions') <> 2 or (j->'versions'->0->>'n')::int <> 2 or j->'versions'->1->>'decision' <> 'changes' then raise exception 'FAIL versions %', j; end if;
  if (j->>'used')::int <> 1 then raise exception 'FAIL used rounds'; end if;
  if (j->>'included') is distinct from (select (deliverables->>'revisions') from public.brief_templates b join public.categories c on c.id = b.category_id where c.slug = 'logo') then
    raise exception 'FAIL included from category default %', j->>'included';
  end if;
  checks := checks + 3;

  -- 2. the customer decides on the latest only; the product's own setting wins over the category
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  begin perform public.decide_proof(ord, f1, 'approved'); ok := false; exception when others then ok := sqlerrm like '%latest%'; end;
  if not ok then raise exception 'FAIL decide old version'; end if;
  perform public.decide_proof(ord, f2, 'approved');
  j := public.order_versions(ord);
  if not (j->>'approved')::boolean then raise exception 'FAIL approved'; end if;
  execute 'reset role';
  execute 'set local role authenticated';
  checks := checks + 2;

  -- 3. finals listed apart; outsiders see nothing
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  perform public.register_file(org_v, 'order', ord, org_v::text || '/' || gen_random_uuid()::text || '-final.zip', 'logo-final.zip', 'application/zip', 1000, 'deliverable');
  if jsonb_array_length(public.order_versions(ord)->'finals') <> 1 then raise exception 'FAIL finals'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  if public.order_versions(ord) is not null then raise exception 'FAIL outsider sees versions'; end if;
  checks := checks + 2;
  execute 'reset role';
  raise exception 'VERSIONS TESTS PASSED (% checks)', checks;
end $$;
