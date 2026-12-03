-- Payment engine (test provider, bank transfer, refunds, settlement, payouts). Always rolls back.
do $$
declare
  u_v uuid := gen_random_uuid(); u_b uuid := gen_random_uuid(); u_x uuid := gen_random_uuid(); fin uuid := gen_random_uuid();
  org_v uuid; org_b uuid; org_x uuid; ord uuid; ord2 uuid; p public.payments; po public.payouts; ok boolean; checks int := 0; n int; e public.settlement_entries;
begin
  update public.feature_flags set enabled = true where key = 'auth.signup_open';
  update public.feature_flags set enabled = false where key = 'payments.test';
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_v, 'pv@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_b, 'pb@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_x, 'px@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (fin, 'pfin@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  update public.profiles set platform_role = 'finance' where id = fin;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select (public.create_organization('Pay Vendor', 'pay-vendor', '{print_house}')).id into org_v;
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  select (public.create_organization('Pay Buyer', 'pay-buyer', '{customer}')).id into org_b;
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  select (public.create_organization('Pay Stranger', 'pay-stranger', '{customer}')).id into org_x;
  execute 'reset role';
  -- 1,000 + 18% VAT = 1,180 ₪; commission 10% of goods = 100 ₪
  insert into public.orders(buyer_org_id, buyer_user_id, vendor_org_id, status, fulfillment, subtotal, vat_exempt, vat, total, commission_bps, commission, lead_days)
  values (org_b, u_b, org_v, 'pending_vendor', 'pickup', 100000, false, 18000, 118000, 1000, 10000, 3) returning id into ord;
  insert into public.orders(buyer_org_id, buyer_user_id, vendor_org_id, status, fulfillment, subtotal, vat_exempt, vat, total, commission_bps, commission, lead_days)
  values (org_b, u_b, org_v, 'accepted', 'pickup', 50000, false, 9000, 59000, 1000, 5000, 3) returning id into ord2;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  -- 1. test provider is off in Production (flag) → refused
  begin perform public.pay_order_test(ord2, 'success'); ok := false; exception when others then ok := sqlerrm like '%not available%'; end;
  if not ok then raise exception 'FAIL test payments without flag'; end if; checks := checks + 1;
  execute 'reset role'; update public.feature_flags set enabled = true where key = 'payments.test'; execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  -- 2. nothing to pay before the business confirms
  begin perform public.pay_order_test(ord, 'success'); ok := false; exception when others then ok := sqlerrm like '%nothing to pay%'; end;
  if not ok then raise exception 'FAIL paid before acceptance'; end if; checks := checks + 1;
  if public.order_amount_due(ord2) <> 59000 then raise exception 'FAIL due'; end if; checks := checks + 1;
  -- 3. a stranger cannot pay or see
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  begin perform public.pay_order_test(ord2, 'success'); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL stranger pays'; end if; checks := checks + 1;
  -- 4. declined card: nothing paid, failure recorded, email queued
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  p := public.pay_order_test(ord2, 'decline');
  if p.status <> 'failed' or (select payment_status from public.orders where id = ord2) <> 'unpaid' then raise exception 'FAIL decline'; end if; checks := checks + 1;
  -- 5. success: order paid, settlement pending (not completed), customer can't pay twice
  p := public.pay_order_test(ord2, 'success');
  if p.status <> 'succeeded' or p.amount <> 59000 or not p.test then raise exception 'FAIL success'; end if; checks := checks + 1;
  if (select payment_status from public.orders where id = ord2) <> 'paid' then raise exception 'FAIL order not paid'; end if; checks := checks + 1;
  begin perform public.pay_order_test(ord2, 'success'); ok := false; exception when others then ok := sqlerrm like '%nothing to pay%'; end;
  if not ok then raise exception 'FAIL double payment'; end if; checks := checks + 1;
  execute 'reset role';
  select * into e from public.settlement_entries where order_id = ord2;
  if e.status <> 'pending' or e.commission <> 5000 or e.commission_vat <> 900 or e.net <> 59000 - 5900 then raise exception 'FAIL settlement % % %', e.status, e.commission, e.net; end if; checks := checks + 1;
  if not exists (select 1 from public.email_outbox where template_key = 'pay.success' and to_user = u_b) then raise exception 'FAIL pay email'; end if; checks := checks + 1;
  if not exists (select 1 from public.email_outbox where template_key = 'pay.failed' and to_user = u_b) then raise exception 'FAIL fail email'; end if; checks := checks + 1;
  -- 6. buyer sees own payment; stranger sees nothing; buyer can't read settlement
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.payments where order_id = ord2; if n <> 2 then raise exception 'FAIL buyer payments %', n; end if; checks := checks + 1;
  select count(*) into n from public.settlement_entries; if n <> 0 then raise exception 'FAIL buyer sees settlement'; end if; checks := checks + 1;
  begin insert into public.payments(order_id, buyer_org_id, vendor_org_id, amount, method, provider, status) values (ord2, org_b, org_v, 1, 'test_card', 'tunnel_test', 'succeeded'); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL direct insert'; end if; checks := checks + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  select count(*) into n from public.payments; if n <> 0 then raise exception 'FAIL stranger sees payments'; end if; checks := checks + 1;
  -- 7. refunds: only the business/finance; bounded by amount; commission shrinks
  begin perform public.refund_payment(p.id, 1000, 'x reason'); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL stranger refunds'; end if; checks := checks + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  begin perform public.refund_payment(p.id, 60000, 'too much'); ok := false; exception when others then ok := sqlerrm like '%bad amount%'; end;
  if not ok then raise exception 'FAIL over-refund'; end if; checks := checks + 1;
  perform public.refund_payment(p.id, 29500, 'half back');
  execute 'reset role';
  if (select payment_status from public.orders where id = ord2) <> 'partially_refunded' then raise exception 'FAIL partial status'; end if; checks := checks + 1;
  select * into e from public.settlement_entries where order_id = ord2;
  if e.gross <> 29500 or e.commission <> 2500 then raise exception 'FAIL refund settlement % %', e.gross, e.commission; end if; checks := checks + 1;
  -- 8. completing releases the money; finance creates and marks a payout
  update public.orders set status = 'completed' where id = ord2;
  if (select status from public.settlement_entries where order_id = ord2) <> 'available' then raise exception 'FAIL available'; end if; checks := checks + 1;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  begin perform public.create_payout(org_v); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL vendor creates payout'; end if; checks := checks + 1;
  select count(*) into n from public.settlement_entries where vendor_org_id = org_v; if n <> 1 then raise exception 'FAIL vendor reads own ledger'; end if; checks := checks + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', fin, 'role', 'authenticated')::text, true);
  po := public.create_payout(org_v);
  if po.amount <> e.net or po.entries <> 1 then raise exception 'FAIL payout amount'; end if; checks := checks + 1;
  begin perform public.create_payout(org_v); ok := false; exception when others then ok := sqlerrm like '%nothing%'; end;
  if not ok then raise exception 'FAIL double payout'; end if; checks := checks + 1;
  begin perform public.mark_payout(po.id, true, ''); ok := false; exception when others then ok := sqlerrm like '%reference%'; end;
  if not ok then raise exception 'FAIL payout without reference'; end if; checks := checks + 1;
  po := public.mark_payout(po.id, true, 'BANK-7781');
  if po.status <> 'paid' or (select status from public.settlement_entries where order_id = ord2) <> 'paid' then raise exception 'FAIL mark paid'; end if; checks := checks + 1;
  -- 9. after payout only TUNNEL finance can refund
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  begin perform public.refund_payment(p.id, 100, 'late'); ok := false; exception when others then ok := sqlerrm like '%paid out%'; end;
  if not ok then raise exception 'FAIL refund after payout'; end if; checks := checks + 1;
  -- 10. bank transfer: reported → business confirms → paid; can't confirm twice
  execute 'reset role';
  update public.orders set status = 'accepted' where id = ord;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  begin perform public.report_bank_transfer(ord, ''); ok := false; exception when others then ok := sqlerrm like '%reference%'; end;
  if not ok then raise exception 'FAIL transfer without reference'; end if; checks := checks + 1;
  p := public.report_bank_transfer(ord, 'HAP-1234');
  if p.status <> 'pending' or (select payment_status from public.orders where id = ord) <> 'unpaid' then raise exception 'FAIL reported'; end if; checks := checks + 1;
  begin perform public.pay_order_test(ord, 'success'); ok := false; exception when others then ok := sqlerrm like '%in progress%'; end;
  if not ok then raise exception 'FAIL card while transfer pending'; end if; checks := checks + 1;
  begin perform public.confirm_bank_transfer(p.id, true); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL buyer confirms own transfer'; end if; checks := checks + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  p := public.confirm_bank_transfer(p.id, true);
  if p.status <> 'succeeded' or p.confirmed_by <> u_v or (select payment_status from public.orders where id = ord) <> 'paid' then raise exception 'FAIL confirm'; end if; checks := checks + 1;
  begin perform public.confirm_bank_transfer(p.id, true); ok := false; exception when others then ok := sqlerrm like '%not pending%'; end;
  if not ok then raise exception 'FAIL confirm twice'; end if; checks := checks + 1;
  execute 'reset role';
  -- 11. a transfer went straight to the business: no payout from TUNNEL, commission due instead
  if (select collected_by from public.settlement_entries where order_id = ord) <> 'vendor' then raise exception 'FAIL collected_by'; end if; checks := checks + 1;
  update public.orders set status = 'completed' where id = ord;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', fin, 'role', 'authenticated')::text, true);
  begin perform public.create_payout(org_v); ok := false; exception when others then ok := sqlerrm like '%nothing%'; end;
  if not ok then raise exception 'FAIL payout of vendor-collected money'; end if; checks := checks + 1;
  execute 'reset role';
  raise exception 'PAYMENTS TESTS PASSED (% checks)', checks;
end $$;
