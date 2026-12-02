-- Reviews, conversations, support tickets, portfolio: access rules and isolation. Always rolls back.
do $$
declare
  u_v uuid := gen_random_uuid(); u_b uuid := gen_random_uuid(); u_c uuid := gen_random_uuid(); u_e uuid := gen_random_uuid(); staff uuid := gen_random_uuid();
  org_v uuid; org_b uuid; org_c uuid; app uuid; ord uuid; ord_open uuid; rev uuid; conv uuid; conv2 uuid; tk uuid; dsp uuid; cat uuid;
  n int; ok boolean; checks int := 0; r record; role_designer uuid;
  claims text;
begin
  update public.feature_flags set enabled = true where key = 'auth.signup_open';
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_v, 'v-soc@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_b, 'b-soc@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_c, 'c-soc@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_e, 'e-soc@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (staff, 'staff-soc@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  update public.profiles set platform_role = 'admin' where id = staff;
  select id into cat from public.categories where slug = 'logo';
  execute 'set local role authenticated';

  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select (public.create_organization('Studio V', 'studio-v-soc', '{graphic_designer}')).id into org_v;
  select id into app from public.submit_vendor_application(org_v, jsonb_build_object('legal_entity','exempt_dealer','legal_name','Studio V','tax_id','000000018',
    'owner_name','Vee','contact_email','v@v.co','contact_phone','0501234567','business_types', jsonb_build_array('graphic_designer'),
    'category_ids', jsonb_build_array(cat),'accept_terms', true));
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  select (public.create_organization('Cafe B', 'cafe-b-soc', '{customer}')).id into org_b;
  perform set_config('request.jwt.claims', json_build_object('sub', u_c, 'role', 'authenticated')::text, true);
  select (public.create_organization('Other C', 'other-c-soc', '{customer}')).id into org_c;

  -- vendor not approved yet: nobody can open a direct conversation to it
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  begin perform public.start_conversation(org_b, org_v, 'hello'); ok := false; exception when others then ok := sqlerrm like '%not reachable%'; end;
  if not ok then raise exception 'FAIL message to unapproved vendor'; end if; checks := checks + 1;

  perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
  perform public.review_vendor_application(app, 'approved', null);
  execute 'reset role';
  -- one completed and one open order between B and V (lifecycle is covered in orders.sql)
  insert into public.orders(buyer_org_id, buyer_user_id, vendor_org_id, status, fulfillment, subtotal, vat_exempt, vat, total, commission_bps, commission, lead_days)
  values (org_b, u_b, org_v, 'completed', 'digital', 100000, true, 0, 100000, 1000, 10000, 5) returning id into ord;
  insert into public.orders(buyer_org_id, buyer_user_id, vendor_org_id, status, fulfillment, subtotal, vat_exempt, vat, total, commission_bps, commission, lead_days)
  values (org_b, u_b, org_v, 'accepted', 'digital', 50000, true, 0, 50000, 1000, 5000, 5) returning id into ord_open;
  execute 'set local role authenticated';

  -- ---------------- reviews
  perform set_config('request.jwt.claims', json_build_object('sub', u_c, 'role', 'authenticated')::text, true);
  begin perform public.leave_review(ord, 5, 'great'); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL outsider reviewed'; end if; checks := checks + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  begin perform public.leave_review(ord_open, 5, 'early'); ok := false; exception when others then ok := sqlerrm like '%not completed%'; end;
  if not ok then raise exception 'FAIL review before completion'; end if; checks := checks + 1;
  begin perform public.leave_review(ord, 6, 'x'); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL rating 6 accepted'; end if; checks := checks + 1;
  rev := public.leave_review(ord, 4, 'עבודה מצוינת');
  begin perform public.leave_review(ord, 5, 'again'); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL second review for same order'; end if; checks := checks + 1;
  begin perform public.reply_review(rev, 'my own reply'); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL buyer replied as vendor'; end if; checks := checks + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  perform public.reply_review(rev, 'תודה!');
  if (select vendor_reply from public.reviews where id = rev) <> 'תודה!' then raise exception 'FAIL vendor reply'; end if; checks := checks + 1;
  begin update public.reviews set rating = 5 where id = rev; exception when others then null; end;
  if (select rating from public.reviews where id = rev) <> 4 then raise exception 'FAIL vendor edited rating'; end if; checks := checks + 1;
  -- public (anon) sees it and the average
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '', true);
  select * into r from public.vendor_rating(org_v);
  if r.avg <> 4.0 or r.count <> 1 then raise exception 'FAIL rating %', row_to_json(r); end if; checks := checks + 1;
  if (select count(*) from public.reviews where vendor_org_id = org_v) <> 1 then raise exception 'FAIL anon read review'; end if; checks := checks + 1;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_c, 'role', 'authenticated')::text, true);
  begin perform public.moderate_review(rev, true); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL user moderated'; end if; checks := checks + 1;

  -- ---------------- conversations
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  begin perform public.start_conversation(org_c, org_v, 'spoof'); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL start from foreign workspace'; end if; checks := checks + 1;
  conv := public.start_conversation(org_b, org_v, 'Logo for the café');
  if public.start_conversation(org_b, org_v, 'again') <> conv then raise exception 'FAIL direct conversation not reused'; end if; checks := checks + 1;
  perform public.send_message(conv, org_b, 'שלום, אפשר הצעה?');
  begin perform public.send_message(conv, org_v, 'spoof as vendor'); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL sent as other workspace'; end if; checks := checks + 1;
  begin insert into public.messages(conversation_id, sender_id, sender_org_id, body) values (conv, u_b, org_b, 'direct insert'); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL direct insert into messages'; end if; checks := checks + 1;

  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select * into r from public.inbox(org_v) where id = conv;
  if r.unread <> 1 or r.other_names <> 'Cafe B' then raise exception 'FAIL vendor inbox %', row_to_json(r); end if; checks := checks + 1;
  perform public.send_message(conv, org_v, 'בשמחה');
  select * into r from public.inbox(org_v) where id = conv;
  if r.unread <> 0 then raise exception 'FAIL unread after reply'; end if; checks := checks + 1;
  conv2 := public.order_conversation(ord_open);
  if public.order_conversation(ord_open) <> conv2 then raise exception 'FAIL order conversation not unique'; end if; checks := checks + 1;

  perform set_config('request.jwt.claims', json_build_object('sub', u_c, 'role', 'authenticated')::text, true);
  if (select count(*) from public.messages where conversation_id = conv) <> 0 then raise exception 'FAIL outsider reads messages'; end if;
  if (select count(*) from public.inbox(org_b)) <> 0 then raise exception 'FAIL outsider reads foreign inbox'; end if;
  begin perform public.order_conversation(ord_open); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL outsider opened order chat'; end if; checks := checks + 3;
  -- C never ordered from B and B is not a vendor: C can't cold-message B
  begin perform public.start_conversation(org_c, org_b, 'spam'); ok := false; exception when others then ok := sqlerrm like '%not reachable%'; end;
  if not ok then raise exception 'FAIL cold message to non-vendor'; end if; checks := checks + 1;

  -- a teammate invited later sees the workspace's conversations
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  select id into role_designer from public.org_roles where org_id = org_b and key = 'designer';
  claims := (public.invite_member(org_b, 'e-soc@t.test', role_designer)).token;
  perform set_config('request.jwt.claims', json_build_object('sub', u_e, 'role', 'authenticated', 'email', 'e-soc@t.test')::text, true);
  perform public.accept_invitation(claims);
  if (select count(*) from public.messages where conversation_id = conv) <> 2 then raise exception 'FAIL teammate cannot read'; end if; checks := checks + 1;

  -- ---------------- support
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  begin perform public.open_ticket(org_b, 'dispute', 'Late delivery', 'details', null); ok := false; exception when others then ok := sqlerrm like '%needs order%'; end;
  if not ok then raise exception 'FAIL dispute without order'; end if; checks := checks + 1;
  dsp := public.open_ticket(org_b, 'dispute', 'Late delivery', 'The files arrived late', ord_open);
  if (select priority from public.support_tickets where id = dsp) <> 'high' then raise exception 'FAIL dispute priority'; end if; checks := checks + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_c, 'role', 'authenticated')::text, true);
  begin perform public.open_ticket(org_c, 'dispute', 'Not mine', 'x', ord_open); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL dispute on foreign order'; end if; checks := checks + 1;
  tk := public.open_ticket(null, 'account', 'Cannot log in', 'help');
  if (select count(*) from public.support_tickets) <> 1 then raise exception 'FAIL ticket isolation (C sees %)', (select count(*) from public.support_tickets); end if; checks := checks + 1;
  begin perform public.reply_ticket(dsp, 'peek'); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL reply to foreign ticket'; end if; checks := checks + 1;
  begin perform public.set_ticket_status(tk, 'open'); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL customer reopened'; end if; checks := checks + 1;

  perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
  if (select count(*) from public.support_tickets) <> 2 then raise exception 'FAIL staff sees all'; end if; checks := checks + 1;
  perform public.reply_ticket(dsp, 'Checking with the vendor', false);
  perform public.reply_ticket(dsp, 'vendor was late twice', true);
  perform public.assign_ticket(dsp, staff);
  if (select status from public.support_tickets where id = dsp) <> 'waiting_customer' then raise exception 'FAIL status after staff reply'; end if; checks := checks + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  if (select count(*) from public.ticket_messages where ticket_id = dsp) <> 2 then raise exception 'FAIL customer sees internal note'; end if; checks := checks + 1;
  begin perform public.reply_ticket(dsp, 'sneaky', true); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL customer internal note'; end if; checks := checks + 1;
  perform public.reply_ticket(dsp, 'Thanks');
  if (select status from public.support_tickets where id = dsp) <> 'open' then raise exception 'FAIL reopen on customer reply'; end if;
  perform public.set_ticket_status(dsp, 'resolved');
  if (select status from public.support_tickets where id = dsp) <> 'resolved' then raise exception 'FAIL customer resolve'; end if; checks := checks + 2;

  -- ---------------- portfolio
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  begin insert into public.portfolio_items(org_id, title, images, published) values (org_v, 'Empty', '{}', true); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL published without images'; end if; checks := checks + 1;
  begin insert into public.portfolio_items(org_id, title, images) values (org_v, 'Escape', array[org_b::text || '/x.png']); ok := false;
  exception when others then ok := sqlerrm like '%workspace folder%'; end;
  if not ok then raise exception 'FAIL foreign image path'; end if; checks := checks + 1;
  insert into public.portfolio_items(org_id, title, images, published) values (org_v, 'Café brand', array[org_v::text || '/a1.webp'], true);
  insert into public.portfolio_items(org_id, title, images, published) values (org_v, 'Draft work', array[org_v::text || '/a2.webp'], false);
  perform set_config('request.jwt.claims', json_build_object('sub', u_c, 'role', 'authenticated')::text, true);
  if (select count(*) from public.portfolio_items where org_id = org_v) <> 1 then raise exception 'FAIL outsider sees drafts'; end if; checks := checks + 1;
  begin insert into public.portfolio_items(org_id, title, images) values (org_v, 'Hijack', array[org_v::text || '/h.png']); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL outsider wrote portfolio'; end if; checks := checks + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_e, 'role', 'authenticated')::text, true);
  begin insert into public.portfolio_items(org_id, title, images) values (org_b, 'No perm', array[org_b::text || '/h.png']); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL designer without catalog.manage wrote portfolio'; end if; checks := checks + 1;

  raise exception 'SOCIAL LAYER TESTS PASSED (% checks)', checks;
end $$;
