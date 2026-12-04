-- Payments completion (M35): disputes hold the payout and end in a refund or a reasoned rejection; credit-note
-- tracking; reconciliation finds mismatches; report is scoped. Always rolls back.
do $$
declare
  u_v uuid := gen_random_uuid(); u_b uuid := gen_random_uuid(); u_x uuid := gen_random_uuid(); fin uuid := gen_random_uuid();
  org_v uuid; org_b uuid; org_x uuid; ord uuid; ord2 uuid; p public.payments; d public.payment_disputes; ok boolean; checks int := 0; n int; r record; rf uuid;
begin
  update public.feature_flags set enabled = true where key in ('auth.signup_open', 'payments.test');
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_v, 'dv@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_b, 'db@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_x, 'dx@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (fin, 'dfin@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  update public.profiles set platform_role = 'finance' where id = fin;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select (public.create_organization('Disp Vendor', 'disp-vendor', '{print_house}')).id into org_v;
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  select (public.create_organization('Disp Buyer', 'disp-buyer', '{customer}')).id into org_b;
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  select (public.create_organization('Disp Stranger', 'disp-stranger', '{customer}')).id into org_x;
  execute 'reset role';
  insert into public.orders(buyer_org_id, buyer_user_id, vendor_org_id, status, fulfillment, subtotal, vat_exempt, vat, total, commission_bps, commission, lead_days)
  values (org_b, u_b, org_v, 'accepted', 'pickup', 100000, false, 18000, 118000, 1000, 10000, 3) returning id into ord;
  insert into public.orders(buyer_org_id, buyer_user_id, vendor_org_id, status, fulfillment, subtotal, vat_exempt, vat, total, commission_bps, commission, lead_days)
  values (org_b, u_b, org_v, 'accepted', 'pickup', 50000, false, 9000, 59000, 1000, 5000, 3) returning id into ord2;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  -- 1. no dispute before paying; then pay both orders
  begin perform public.open_dispute(ord, 'quality', 'The print is blurry on every card', 10000); ok := false; exception when others then ok := sqlerrm like '%nothing paid%'; end;
  if not ok then raise exception 'FAIL dispute unpaid'; end if; checks := checks + 1;
  p := public.pay_order_test(ord, 'success'); p := public.pay_order_test(ord2, 'success');
  -- 2. stranger can't open; amount capped; one active dispute per order
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  begin perform public.open_dispute(ord, 'quality', 'The print is blurry on every card', 10000); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL stranger dispute'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  begin perform public.open_dispute(ord, 'quality', 'The print is blurry on every card', 999999); ok := false; exception when others then ok := sqlerrm like '%bad amount%'; end;
  if not ok then raise exception 'FAIL amount cap'; end if;
  d := public.open_dispute(ord, 'quality', 'The print is blurry on every card', 30000);
  begin perform public.open_dispute(ord, 'other', 'Second dispute on same order', 1000); ok := false; exception when others then ok := sqlerrm like '%already open%'; end;
  if not ok then raise exception 'FAIL second dispute'; end if;
  checks := checks + 4;
  -- direct writes are impossible (no write policy)
  update public.payment_disputes set status = 'resolved_refund' where id = d.id;
  if (select status from public.payment_disputes where id = d.id) <> 'open' then raise exception 'FAIL direct write'; end if;
  checks := checks + 1;

  -- 3. the money is held: completed order is not paid out while the dispute is open
  execute 'reset role';
  perform set_config('tunnel.internal', 'on', true);
  update public.orders set status = 'completed' where id in (ord, ord2);
  perform set_config('tunnel.internal', 'off', true);
  if not (select on_hold from public.settlement_entries where order_id = ord) then raise exception 'FAIL hold'; end if;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', fin, 'role', 'authenticated')::text, true);
  if (public.create_payout(org_v)).amount <> (select net from public.settlement_entries where order_id = ord2) then raise exception 'FAIL payout included held money'; end if;
  if (select status from public.settlement_entries where order_id = ord) <> 'available' then raise exception 'FAIL held entry moved'; end if;
  checks := checks + 2;

  -- 4. vendor replies without refund → customer escalates → TUNNEL rejects with a reason → hold released
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  begin perform public.reply_dispute(d.id, 'not yours', null); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL stranger reply'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  d := public.reply_dispute(d.id, 'We sent a proof and it was approved', null);
  if d.status <> 'vendor_replied' then raise exception 'FAIL reply'; end if;
  begin perform public.resolve_dispute(d.id, 0, 'vendor tries to decide'); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL vendor resolves'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  d := public.dispute_customer_action(d.id, 'escalate');
  if d.status <> 'escalated' then raise exception 'FAIL escalate'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', fin, 'role', 'authenticated')::text, true);
  begin perform public.resolve_dispute(d.id, 0, 'no'); ok := false; exception when others then ok := sqlerrm like '%reason required%'; end;
  if not ok then raise exception 'FAIL reason'; end if;
  d := public.resolve_dispute(d.id, 0, 'Proof approved by the customer before printing');
  if d.status <> 'rejected' or (select on_hold from public.settlement_entries where order_id = ord) then raise exception 'FAIL reject'; end if;
  checks := checks + 6;

  -- 5. second dispute: vendor accepts a partial refund → refund recorded, order partially refunded, credit note awaited
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  d := public.open_dispute(ord, 'not_as_described', 'Wrong paper weight on half of the cards', 20000);
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  d := public.reply_dispute(d.id, 'Sorry — refunding the difference', 20000);
  if d.status <> 'resolved_refund' or d.refund_id is null then raise exception 'FAIL vendor refund'; end if;
  if (select payment_status from public.orders where id = ord) <> 'partially_refunded' then raise exception 'FAIL partial'; end if;
  rf := d.refund_id;
  if (select credit_note_status from public.refunds where id = rf) <> 'awaiting_provider' then raise exception 'FAIL credit default'; end if;
  begin perform public.set_credit_note(rf, 'issued', ''); ok := false; exception when others then ok := sqlerrm like '%document number%'; end;
  if not ok then raise exception 'FAIL credit number'; end if;
  perform public.set_credit_note(rf, 'issued', 'CN-1042');
  checks := checks + 4;
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  begin perform public.set_credit_note(rf, 'not_required', null); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL buyer credit note'; end if;
  checks := checks + 1;

  -- 6. reconciliation: clean now; a tampered status shows up; vendor scoped; stranger refused
  perform set_config('request.jwt.claims', json_build_object('sub', fin, 'role', 'authenticated')::text, true);
  select count(*) into n from public.payments_reconcile(org_v);
  if n <> 0 then raise exception 'FAIL clean reconcile %', n; end if;
  execute 'reset role';
  update public.orders set payment_status = 'paid' where id = ord;
  execute 'set local role authenticated';
  select count(*) into n from public.payments_reconcile(org_v) where kind = 'status_mismatch' and order_id = ord;
  if n <> 1 then raise exception 'FAIL mismatch found'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select count(*) into n from public.payments_reconcile(org_v);
  if n <> 1 then raise exception 'FAIL vendor reconcile'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  begin perform * from public.payments_reconcile(org_v); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL stranger reconcile'; end if;
  begin perform * from public.payments_report(null, 6); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL stranger platform report'; end if;
  checks := checks + 5;
  -- 7. report: this month has 2 payments, 177,000 collected, 20,000 refunded, 1 dispute… plus the earlier one
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select * into r from public.payments_report(org_v, 3) limit 1;
  if r.payments <> 2 or r.collected <> 177000 or r.refunded <> 20000 or r.disputes <> 2 then raise exception 'FAIL report %', row_to_json(r); end if;
  checks := checks + 1;
  execute 'reset role';
  raise exception 'PAYMENTS DISPUTES TESTS PASSED (% checks)', checks;
end $$;
