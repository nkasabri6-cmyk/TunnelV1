-- Finance center (M42): partial payments post income and close the invoice record, overpayment refused, receivables and
-- reminders (email queued, not sent; once a day), bills post expenses when paid and undo when reopened, recurring items post
-- once per period and can issue invoice records, budget vs actual, media pass-through kept out of profit, cash-flow forecast,
-- permissions (designer sees nothing, outsider can't touch another workspace). Always rolls back.
do $$
declare
  u_o uuid := gen_random_uuid(); u_d uuid := gen_random_uuid(); u_x uuid := gen_random_uuid();
  org uuid; orgx uuid; cl uuid; sup uuid; doc uuid; doc2 uuid; b1 uuid; ri uuid; ri2 uuid; ok boolean; n int; v bigint; checks int := 0;
  today date := (now() at time zone 'Asia/Jerusalem')::date;
begin
  update public.feature_flags set enabled = true where key = 'auth.signup_open';
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_o, 'fo@t.test', 'authenticated', 'authenticated', '{"full_name":"Owner"}', '00000000-0000-0000-0000-000000000000'),
    (u_d, 'fd@t.test', 'authenticated', 'authenticated', '{"full_name":"Designer"}', '00000000-0000-0000-0000-000000000000'),
    (u_x, 'fx@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  select (public.create_organization('Fin X', 'fin-x', '{ad_agency}')).id into orgx;
  perform set_config('request.jwt.claims', json_build_object('sub', u_o, 'role', 'authenticated')::text, true);
  select (public.create_organization('Fin Agency', 'fin-agency', '{ad_agency}')).id into org;
  execute 'reset role';
  insert into public.memberships(org_id, user_id, role_id) values (org, u_d, (select id from public.org_roles where org_id = org and key = 'designer'));
  execute 'set local role authenticated';

  insert into public.contacts(org_id, kind, name, email) values (org, 'client', 'Client A', 'client-a@example.test') returning id into cl;
  insert into public.contacts(org_id, kind, name) values (org, 'supplier', 'Printer B') returning id into sup;
  -- invoice record: 10,000 ₪ + VAT = 11,800 ₪ (agorot)
  insert into public.biz_documents(org_id, kind, client_id, status, issue_date, items, created_by)
    values (org, 'invoice_record', cl, 'sent', today - 40, '[{"description":"Campaign","qty":1,"unit_price":1000000}]', u_o) returning id into doc;
  if (select due_date from public.biz_documents where id = doc) <> today - 10 then raise exception 'FAIL default due date'; end if;
  checks := checks + 1;

  -- 1. receivables: open, 10 days late; partial payment books income split by VAT ratio
  select balance, days_late into v, n from public.receivables(org) where id = doc;
  if v <> 1180000 or n <> 10 then raise exception 'FAIL receivable % %', v, n; end if;
  insert into public.doc_payments(org_id, document_id, amount, method) values (org, doc, 590000, 'bank_transfer');
  select amount into v from public.finance_entries where document_id = doc and source = 'payment';
  if v <> 500000 then raise exception 'FAIL income net %', v; end if;
  if (select status from public.biz_documents where id = doc) <> 'sent' then raise exception 'FAIL still open'; end if;
  begin insert into public.doc_payments(org_id, document_id, amount) values (org, doc, 590001); ok := false; exception when others then ok := sqlerrm like '%exceeds balance%'; end;
  if not ok then raise exception 'FAIL overpayment'; end if;
  begin update public.biz_documents set items = '[{"description":"x","qty":1,"unit_price":100}]' where id = doc; ok := false; exception when others then ok := sqlerrm like '%below payments%'; end;
  if not ok then raise exception 'FAIL total below payments'; end if;
  checks := checks + 5;

  -- 2. reminder: email queued for the client (not sent), second one the same day refused; phone note always allowed
  perform public.send_payment_reminder(doc, 'email');
  select count(*) into n from public.payment_reminders where document_id = doc and outbox_id is not null;
  if n <> 1 then raise exception 'FAIL reminder logged'; end if;
  execute 'reset role';
  select count(*) into n from public.email_outbox where template_key = 'pay.reminder' and to_email = 'client-a@example.test' and status in ('queued', 'blocked_demo') and payload->>'amount' like '5,900.00%';
  if n <> 1 then raise exception 'FAIL reminder email queued'; end if;
  execute 'set local role authenticated';
  begin perform public.send_payment_reminder(doc, 'email'); ok := false; exception when others then ok := sqlerrm like '%already reminded%'; end;
  if not ok then raise exception 'FAIL reminder once a day'; end if;
  perform public.send_payment_reminder(doc, 'phone', 'Promised to pay Sunday');
  select reminders into v from public.receivables(org) where id = doc; if v <> 2 then raise exception 'FAIL reminders count'; end if;
  checks := checks + 4;

  -- 3. final payment closes the document; deleting it reopens and removes the income
  insert into public.doc_payments(org_id, document_id, amount, paid_on) values (org, doc, 590000, today) returning id into b1;
  if (select status from public.biz_documents where id = doc) <> 'paid' then raise exception 'FAIL paid'; end if;
  select count(*) into n from public.receivables(org) where id = doc; if n <> 0 then raise exception 'FAIL off receivables'; end if;
  begin perform public.send_payment_reminder(doc, 'email'); ok := false; exception when others then ok := sqlerrm like '%not open%'; end;
  if not ok then raise exception 'FAIL reminder on paid'; end if;
  delete from public.doc_payments where id = b1;
  if (select status from public.biz_documents where id = doc) <> 'sent' then raise exception 'FAIL reopened'; end if;
  select count(*) into n from public.finance_entries where document_id = doc; if n <> 1 then raise exception 'FAIL income removed'; end if;
  checks := checks + 5;

  -- 4. bills: paying books the expense, reopening removes it; supplier from another workspace refused
  insert into public.bills(org_id, supplier_id, description, reference, amount, vat, due_date) values (org, sup, 'Flyers', 'INV-77', 200000, 36000, today + 5) returning id into b1;
  select count(*) into n from public.finance_entries where bill_id = b1; if n <> 0 then raise exception 'FAIL open bill no expense'; end if;
  update public.bills set status = 'paid', method = 'bank_transfer' where id = b1;
  select amount into v from public.finance_entries where bill_id = b1 and kind = 'expense'; if v <> 200000 then raise exception 'FAIL bill expense'; end if;
  update public.bills set status = 'open' where id = b1;
  select count(*) into n from public.finance_entries where bill_id = b1; if n <> 0 then raise exception 'FAIL bill undo'; end if;
  begin insert into public.bills(org_id, supplier_id, description, amount) values (orgx, sup, 'x', 1); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL foreign bill'; end if;
  checks := checks + 4;

  -- 5. recurring: monthly software subscription posts each period once; retainer issues invoice records
  insert into public.recurring_items(org_id, kind, title, amount, category, every, next_date, is_subscription)
    values (org, 'expense', 'Design software', 25000, 'software', 'month', today - 65, true) returning id into ri;
  insert into public.recurring_items(org_id, kind, title, amount, category, contact_id, every, next_date, issue_document)
    values (org, 'income', 'Monthly retainer', 500000, 'services', cl, 'month', today - 3, true) returning id into ri2;
  n := public.recurring_post_due(org);
  if n <> 4 then raise exception 'FAIL recurring posted %', n; end if;
  if public.recurring_post_due(org) <> 0 then raise exception 'FAIL recurring twice'; end if;
  select count(*) into n from public.finance_entries where recurring_id = ri; if n <> 3 then raise exception 'FAIL subscription entries %', n; end if;
  select count(*) into n from public.receivables(org) where client_id = cl; if n <> 2 then raise exception 'FAIL retainer invoice %', n; end if;
  if (select next_date from public.recurring_items where id = ri) <= today then raise exception 'FAIL next date'; end if;
  checks := checks + 5;

  -- 6. media pass-through kept out of profit; budget vs actual
  insert into public.finance_entries(org_id, kind, amount, entry_date, category, is_media, created_by) values (org, 'income', 3000000, today, 'advertising', true, u_o), (org, 'expense', 2800000, today, 'advertising', true, u_o);
  select coalesce(sum(media_in), 0), coalesce(sum(income), 0) into v, n from public.finance_summary(org, today - 100, today);
  if v <> 3000000 or n <> 500000 then raise exception 'FAIL media split % %', v, n; end if;
  insert into public.budgets(org_id, month, kind, category, amount) values (org, date_trunc('month', today)::date, 'expense', 'software', 20000);
  select actual into v from public.budget_vs_actual(org, today) where category = 'software';
  if v <> (select coalesce(sum(amount), 0) from public.finance_entries where org_id = org and category = 'software' and entry_date >= date_trunc('month', today)) then raise exception 'FAIL budget actual'; end if;
  select count(*) into n from public.budget_vs_actual(org, today) where category = 'advertising'; if n <> 0 then raise exception 'FAIL media in budget'; end if;
  checks := checks + 3;

  -- 7. cash flow: open receivables (late = this month) in, open bills out, future recurring both ways
  -- this month: the open balance in and the bill out; the monthly retainer lands in this or next month depending on the day
  select expected_in, expected_out into v, n from public.cashflow_forecast(org, 3) where month = date_trunc('month', today)::date;
  if v < 590000 or n < 236000 then raise exception 'FAIL cashflow now % %', v, n; end if;
  select sum(expected_in) into v from public.cashflow_forecast(org, 3);
  if v < 590000 + 590000 then raise exception 'FAIL cashflow with retainer %', v; end if;
  select count(*) into n from public.cashflow_forecast(org, 3); if n <> 3 then raise exception 'FAIL cashflow months'; end if;
  checks := checks + 2;

  -- 8. permissions: designer and outsider see nothing and can't act
  perform set_config('request.jwt.claims', json_build_object('sub', u_d, 'role', 'authenticated')::text, true);
  select count(*) into n from public.receivables(org); if n <> 0 then raise exception 'FAIL designer receivables'; end if;
  select count(*) into n from public.bills; if n <> 0 then raise exception 'FAIL designer bills'; end if;
  begin perform public.recurring_post_due(org); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL designer recurring'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  begin perform public.send_payment_reminder(doc, 'phone'); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL outsider reminder'; end if;
  begin insert into public.doc_payments(org_id, document_id, amount) values (org, doc, 100); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL outsider payment'; end if;
  select count(*) into n from public.doc_payments; if n <> 0 then raise exception 'FAIL outsider sees payments'; end if;
  checks := checks + 6;
  execute 'reset role';
  raise exception 'FINANCE CENTER TESTS PASSED (% checks)', checks;
end $$;
