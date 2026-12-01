-- Business OS: CRM, projects, tasks, documents, finance, permissions & isolation. Always rolls back.
do $$
declare
  u_o uuid := gen_random_uuid(); u_d uuid := gen_random_uuid(); u_x uuid := gen_random_uuid(); u_f uuid := gen_random_uuid();
  org uuid; org_x uuid; cli uuid; prj uuid; prj2 uuid; t1 uuid; t2 uuid; doc uuid; doc2 uuid; tok text; n int; ok boolean; checks int := 0; r record;
begin
  update public.feature_flags set enabled = true where key = 'auth.signup_open';
  insert into auth.users(id, email, aud, role, instance_id) values
    (u_o, 'owner@b.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
    (u_d, 'designer@b.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
    (u_f, 'finance@b.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
    (u_x, 'other@b.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_o, 'role', 'authenticated')::text, true);
  org := (public.create_organization('Agency O', 'agency-o', '{ad_agency}')).id;
  select token into tok from public.invite_member(org, 'designer@b.test', (select id from public.org_roles where org_id = org and key = 'designer'));
  perform set_config('request.jwt.claims', json_build_object('sub', u_d, 'role', 'authenticated')::text, true);
  perform public.accept_invitation(tok);
  perform set_config('request.jwt.claims', json_build_object('sub', u_o, 'role', 'authenticated')::text, true);
  select token into tok from public.invite_member(org, 'finance@b.test', (select id from public.org_roles where org_id = org and key = 'finance'));
  perform set_config('request.jwt.claims', json_build_object('sub', u_f, 'role', 'authenticated')::text, true);
  perform public.accept_invitation(tok);

  -- owner: private client (not from the marketplace), projects, tasks
  perform set_config('request.jwt.claims', json_build_object('sub', u_o, 'role', 'authenticated')::text, true);
  insert into public.contacts(org_id, kind, name, email, created_by) values (org, 'client', 'מסעדת הנמל', 'port@x.co', u_o) returning id into cli;
  insert into public.projects(org_id, client_id, title, budget, created_by) values (org, cli, 'מיתוג מחדש', 1200000, u_o) returning id into prj;
  insert into public.projects(org_id, title, created_by) values (org, 'פרויקט סודי', u_o) returning id into prj2;
  insert into public.project_members(project_id, user_id) values (prj, u_d);
  insert into public.tasks(org_id, project_id, title, assignee_id, created_by) values (org, prj, 'סקיצות לוגו', u_d, u_o) returning id into t1;
  insert into public.tasks(org_id, project_id, title, created_by) values (org, prj2, 'משימה סודית', u_o) returning id into t2;
  checks := checks + 1;

  -- documents: per-workspace numbering + DB-computed totals
  insert into public.biz_documents(org_id, kind, client_id, project_id, items, discount, created_by)
  values (org, 'quote', cli, prj, '[{"description":"עיצוב לוגו","qty":1,"unit_price":800000},{"description":"שפה גרפית","qty":2,"unit_price":200000}]', 100000, u_o)
  returning id into doc;
  insert into public.biz_documents(org_id, kind, items, created_by, subtotal, total) values (org, 'quote', '[{"description":"x","qty":1,"unit_price":100}]', u_o, 999999999, 999999999) returning id into doc2;
  select * into r from public.biz_documents where id = doc;
  if r.number <> 1 or r.subtotal <> 1100000 or r.vat <> 198000 or r.total <> 1298000 then raise exception 'FAIL doc totals %', row_to_json(r); end if;
  if (select number from public.biz_documents where id = doc2) <> 2 or (select total from public.biz_documents where id = doc2) <> 118 then raise exception 'FAIL doc2 tamper'; end if;
  begin insert into public.biz_documents(org_id, kind, items, created_by) values (org, 'quote', '[{"description":"","qty":0,"unit_price":1}]', u_o); ok := false;
  exception when others then ok := sqlerrm like '%invalid document line%'; end;
  if not ok then raise exception 'FAIL invalid line'; end if;
  checks := checks + 3;

  -- finance: manual income/expense, summary, profitability
  insert into public.finance_entries(org_id, kind, amount, project_id, contact_id, category, created_by) values
    (org, 'income', 1100000, prj, cli, 'sales', u_o), (org, 'expense', 250000, prj, null, 'printing', u_o), (org, 'expense', 50000, null, null, 'software', u_o);
  select sum(profit) into n from public.finance_summary(org, current_date - 31, current_date + 1);
  if n <> 800000 then raise exception 'FAIL summary %', n; end if;
  select profit into n from public.project_profitability(org) where project_id = prj;
  if n <> 850000 then raise exception 'FAIL project profit %', n; end if;
  begin insert into public.finance_entries(org_id, kind, amount, source, created_by) values (org, 'income', 1, 'marketplace', u_o); ok := false;
  exception when others then ok := true; end;
  if not ok then raise exception 'FAIL fake marketplace entry'; end if;
  checks := checks + 3;

  -- designer: sees assigned project & task only, no clients/finance/docs, can move own task, cannot edit it
  perform set_config('request.jwt.claims', json_build_object('sub', u_d, 'role', 'authenticated')::text, true);
  select count(*) into n from public.projects where org_id = org;
  if n <> 1 then raise exception 'FAIL designer projects %', n; end if;
  select count(*) into n from public.tasks where org_id = org;
  if n <> 1 then raise exception 'FAIL designer tasks %', n; end if;
  select count(*) into n from public.contacts; if n <> 0 then raise exception 'FAIL designer sees clients'; end if;
  select count(*) into n from public.finance_entries; if n <> 0 then raise exception 'FAIL designer sees finance'; end if;
  select count(*) into n from public.biz_documents; if n <> 0 then raise exception 'FAIL designer sees docs'; end if;
  if exists (select 1 from public.finance_summary(org, current_date - 31, current_date + 1)) then raise exception 'FAIL designer summary'; end if;
  if exists (select 1 from public.project_profitability(org)) then raise exception 'FAIL designer profitability'; end if;
  perform public.set_task_status(t1, 'in_progress');
  update public.tasks set title = 'hacked' where id = t1;
  if (select title from public.tasks where id = t1) = 'hacked' then raise exception 'FAIL designer edited task'; end if;
  begin perform public.set_task_status(t2, 'done'); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL designer moved foreign task'; end if;
  insert into public.time_entries(org_id, user_id, project_id, task_id, minutes) values (org, u_d, prj, t1, 90);
  checks := checks + 9;

  -- finance role: sees finance, not projects it isn't on
  perform set_config('request.jwt.claims', json_build_object('sub', u_f, 'role', 'authenticated')::text, true);
  select count(*) into n from public.finance_entries where org_id = org; if n <> 3 then raise exception 'FAIL finance read %', n; end if;
  select count(*) into n from public.tasks where org_id = org; if n <> 0 then raise exception 'FAIL finance sees tasks'; end if;
  checks := checks + 2;

  -- another workspace sees nothing and can't attach to our data
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  org_x := (public.create_organization('Other X', 'other-x', '{customer}')).id;
  select count(*) into n from public.contacts where org_id = org; if n <> 0 then raise exception 'FAIL cross contacts'; end if;
  select count(*) into n from public.projects where org_id = org; if n <> 0 then raise exception 'FAIL cross projects'; end if;
  begin insert into public.tasks(org_id, project_id, title, created_by) values (org_x, prj, 'steal', u_x); ok := false;
  exception when others then ok := sqlerrm like '%another workspace%'; end;
  if not ok then raise exception 'FAIL cross-project task'; end if;
  begin insert into public.tasks(org_id, title, assignee_id, created_by) values (org_x, 'x', u_d, u_x); ok := false;
  exception when others then ok := sqlerrm like '%not a member%'; end;
  if not ok then raise exception 'FAIL assign outsider'; end if;
  begin insert into public.biz_documents(org_id, kind, client_id, items, created_by) values (org_x, 'quote', cli, '[]', u_x); ok := false;
  exception when others then ok := sqlerrm like '%another workspace%'; end;
  if not ok then raise exception 'FAIL cross-client doc'; end if;
  checks := checks + 5;

  -- completed marketplace order posts finance entries once
  execute 'reset role';
  declare o uuid; begin
    insert into public.orders(buyer_org_id, buyer_user_id, vendor_org_id, fulfillment, subtotal, shipping, vat_exempt, vat, total, commission_bps, commission, lead_days, status)
    values (org_x, u_x, org, 'digital', 100000, 0, false, 18000, 118000, 1000, 10000, 3, 'delivered') returning id into o;
    update public.orders set status = 'completed' where id = o;
    if (select count(*) from public.finance_entries where order_id = o) <> 3 then raise exception 'FAIL marketplace posting'; end if;
    if (select amount from public.finance_entries where order_id = o and org_id = org and kind = 'expense') <> 10000 then raise exception 'FAIL commission expense'; end if;
  end;
  checks := checks + 2;

  raise exception 'BUSINESS OS TESTS PASSED (% checks)', checks;
end $$;
