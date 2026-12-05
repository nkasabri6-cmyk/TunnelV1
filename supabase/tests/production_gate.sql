-- Final approval before production (M56): with a proof on the order, production waits for the customer's approval of
-- the latest proof; changes requested or a newer unapproved proof block it; no proof → the business decides.
do $$
declare
  u_b uuid := gen_random_uuid(); u_v uuid := gen_random_uuid();
  org_b uuid; org_v uuid; ord uuid; ord2 uuid; p1 uuid; p2 uuid; ok boolean; checks int := 0;
begin
  update public.feature_flags set enabled = true where key = 'auth.signup_open';
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_b, 'b-pg@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_v, 'v-pg@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select (public.create_organization('Print V', 'print-v-pg', '{print_house}')).id into org_v;
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  select (public.create_organization('Cafe B', 'cafe-b-pg', '{customer}')).id into org_b;
  execute 'reset role';
  insert into public.orders(buyer_org_id, buyer_user_id, vendor_org_id, status, fulfillment, subtotal, vat_exempt, vat, total, commission_bps, commission, lead_days)
  values (org_b, u_b, org_v, 'accepted', 'pickup', 100000, false, 18000, 118000, 1000, 10000, 3) returning id into ord;
  insert into public.orders(buyer_org_id, buyer_user_id, vendor_org_id, status, fulfillment, subtotal, vat_exempt, vat, total, commission_bps, commission, lead_days)
  values (org_b, u_b, org_v, 'accepted', 'pickup', 100000, false, 18000, 118000, 1000, 10000, 3) returning id into ord2;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);

  -- no proof → the business may start
  perform public.transition_order(ord2, 'in_production', null);
  execute 'reset role'; if public.order_proof_state(ord2) <> 'none' then raise exception 'FAIL none'; end if; execute 'set local role authenticated';
  checks := checks + 1;

  -- proof sent → waiting → blocked
  p1 := public.register_file(org_v, 'order', ord, org_v::text || '/' || gen_random_uuid()::text || '-proof1.pdf', 'proof1.pdf', 'application/pdf', 900, 'proof');
  execute 'reset role'; if public.order_proof_state(ord) <> 'waiting' then raise exception 'FAIL waiting'; end if; execute 'set local role authenticated';
  begin perform public.transition_order(ord, 'in_production', null); ok := false; exception when others then ok := sqlerrm like '%proof not approved%'; end;
  if not ok then raise exception 'FAIL blocked while waiting'; end if;
  -- changes requested → still blocked
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  perform public.decide_proof(ord, p1, 'changes', 'Bigger logo');
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  begin perform public.transition_order(ord, 'in_production', null); ok := false; exception when others then ok := sqlerrm like '%proof not approved%'; end;
  if not ok then raise exception 'FAIL blocked after changes'; end if;
  -- a new proof → waiting again; approved → production (same transaction: date the first proof back)
  execute 'reset role';
  update public.file_assets set created_at = now() - interval '1 hour' where id = p1;
  update public.proof_decisions set created_at = now() - interval '1 hour' where file_id = p1;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  p2 := public.register_file(org_v, 'order', ord, org_v::text || '/' || gen_random_uuid()::text || '-proof2.pdf', 'proof2.pdf', 'application/pdf', 900, 'proof');
  execute 'reset role'; if public.order_proof_state(ord) <> 'waiting' then raise exception 'FAIL new proof waiting'; end if; execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  perform public.decide_proof(ord, p2, 'approved', null);
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  perform public.transition_order(ord, 'in_production', null);
  if (select status::text from public.orders where id = ord) <> 'in_production' then raise exception 'FAIL production after approval'; end if;
  checks := checks + 5;

  execute 'reset role';
  raise exception 'PRODUCTION GATE TESTS PASSED (% checks)', checks;
end $$;
