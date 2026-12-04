-- Campaign Marketplace + B2B purchasing (M32): plan → send line as a real request → quote → order linked back;
-- privacy between businesses; purchases filed under the buyer's project. Always rolls back.
do $$
declare
  u_w uuid := gen_random_uuid(); u_b uuid := gen_random_uuid(); u_c uuid := gen_random_uuid(); staff uuid := gen_random_uuid();
  org_w uuid; org_b uuid; org_c uuid; cat_logo uuid; app uuid; camp uuid; l1 uuid; l2 uuid; rfq uuid; rfq2 uuid; q uuid; ord uuid; prj uuid; prj_c uuid;
  ok boolean; n int; checks int := 0; r record;
begin
  update public.feature_flags set enabled = true where key in ('auth.signup_open', 'marketplace.orders');
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_w, 'cw@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_b, 'cb@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_c, 'cc@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (staff, 'cstaff@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  update public.profiles set platform_role = 'admin' where id = staff;
  select id into cat_logo from public.categories where slug = 'logo';
  execute 'set local role authenticated';
  -- designer W, approved for logo
  perform set_config('request.jwt.claims', json_build_object('sub', u_w, 'role', 'authenticated')::text, true);
  select (public.create_organization('Camp Design', 'camp-design', '{graphic_designer}')).id into org_w;
  select id into app from public.submit_vendor_application(org_w, jsonb_build_object('legal_entity','exempt_dealer','legal_name','Camp Design','tax_id','000000018',
    'owner_name','Wee','contact_email','w@w.co','contact_phone','0501234567','business_types', jsonb_build_array('graphic_designer'),
    'category_ids', jsonb_build_array(cat_logo),'accept_terms', true));
  perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
  perform public.review_vendor_application(app, 'approved', null);
  -- buyer B: an agency with a project; outsider C with its own project
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  select (public.create_organization('Camp Agency', 'camp-agency', '{ad_agency}')).id into org_b;
  insert into public.projects(org_id, title) values (org_b, 'Spring launch') returning id into prj;
  perform set_config('request.jwt.claims', json_build_object('sub', u_c, 'role', 'authenticated')::text, true);
  select (public.create_organization('Camp Other', 'camp-other', '{ad_agency}')).id into org_c;
  insert into public.projects(org_id, title) values (org_c, 'Other') returning id into prj_c;

  -- 1. plan a campaign; a foreign project is refused
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  begin insert into public.buyer_campaigns(buyer_org_id, name, project_id) values (org_b, 'Bad', prj_c); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL foreign project on campaign'; end if; checks := checks + 1;
  insert into public.buyer_campaigns(buyer_org_id, created_by, name, budget, project_id) values (org_b, u_b, 'Spring', 1000000, prj) returning id into camp;
  insert into public.campaign_lines(campaign_id, category_id, title, brief, budget) values (camp, cat_logo, 'Logo', 'New logo', 300000) returning id into l1;
  insert into public.campaign_lines(campaign_id, category_id, title, depends_on) values (camp, cat_logo, 'Second logo', l1) returning id into l2;
  checks := checks + 1;
  -- link columns cannot be set by hand
  update public.campaign_lines set vendor_org_id = org_w, quote_request_id = null where id = l1;
  if (select vendor_org_id from public.campaign_lines where id = l1) is not null then raise exception 'FAIL manual link'; end if; checks := checks + 1;

  -- 2. outsider sees nothing and cannot send
  perform set_config('request.jwt.claims', json_build_object('sub', u_c, 'role', 'authenticated')::text, true);
  select count(*) into n from public.buyer_campaigns where id = camp;
  if n <> 0 then raise exception 'FAIL outsider sees campaign'; end if;
  begin perform public.send_campaign_line(l1, org_w); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL outsider send'; end if;
  select count(*) into n from public.campaign_overview(camp);
  if n <> 0 then raise exception 'FAIL outsider overview'; end if;
  checks := checks + 3;

  -- 3. send: own business refused; to W creates a real targeted request; double send refused
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  begin perform public.send_campaign_line(l1, org_b); ok := false; exception when others then ok := sqlerrm like '%own business%'; end;
  if not ok then raise exception 'FAIL send to self'; end if;
  begin perform public.send_campaign_line(l1, org_c); ok := false; exception when others then ok := sqlerrm like '%not available%'; end;
  if not ok then raise exception 'FAIL send to unapproved'; end if;
  rfq := public.send_campaign_line(l1, org_w);
  if (select target_vendor_id from public.quote_requests where id = rfq) <> org_w then raise exception 'FAIL rfq target'; end if;
  if (select status from public.buyer_campaigns where id = camp) <> 'active' then raise exception 'FAIL campaign active'; end if;
  begin perform public.send_campaign_line(l1, org_w); ok := false; exception when others then ok := sqlerrm like '%already sent%'; end;
  if not ok then raise exception 'FAIL double send'; end if;
  rfq2 := public.send_campaign_line(l2, null);  -- open market
  checks := checks + 5;

  -- 4. W sees the request but not the campaign; quotes; B accepts → order linked to line + project
  perform set_config('request.jwt.claims', json_build_object('sub', u_w, 'role', 'authenticated')::text, true);
  select count(*) into n from public.quote_requests where id = rfq;
  if n <> 1 then raise exception 'FAIL vendor cannot see request'; end if;
  select count(*) into n from public.buyer_campaigns;
  if n <> 0 then raise exception 'FAIL vendor sees campaign'; end if;
  select count(*) into n from public.campaign_lines;
  if n <> 0 then raise exception 'FAIL vendor sees lines'; end if;
  q := public.submit_quote(rfq, org_w, 250000, 7, 'Logo', 2, true, null, current_date + 14);
  checks := checks + 3;
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  select * into r from public.campaign_overview(camp) where line_id = l1;
  if r.quotes <> 1 or r.best_quote <> 250000 then raise exception 'FAIL overview quotes %', row_to_json(r); end if;
  ord := public.accept_quote(q, 'digital', null, null);
  select * into r from public.campaign_overview(camp) where line_id = l1;
  if r.order_id <> ord or r.vendor_org_id <> org_w then raise exception 'FAIL line not linked %', row_to_json(r); end if;
  if (select buyer_project_id from public.orders where id = ord) is distinct from prj then raise exception 'FAIL order project'; end if;
  checks := checks + 3;

  -- 5. B2B: file under project — foreign project refused; outsider cannot; finance entry follows the project
  begin perform public.set_order_project(ord, prj_c); ok := false; exception when others then ok := sqlerrm like '%not your project%'; end;
  if not ok then raise exception 'FAIL foreign project on order'; end if;
  perform public.set_order_project(ord, null);
  if (select buyer_project_id from public.orders where id = ord) is not null then raise exception 'FAIL unassign'; end if;
  perform public.set_order_project(ord, prj);
  perform set_config('request.jwt.claims', json_build_object('sub', u_c, 'role', 'authenticated')::text, true);
  begin perform public.set_order_project(ord, prj_c); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL outsider assign'; end if;
  checks := checks + 3;
  execute 'reset role';
  perform set_config('tunnel.internal', 'on', true);
  update public.orders set status = 'completed' where id = ord;
  perform set_config('tunnel.internal', 'off', true);
  if not exists (select 1 from public.finance_entries where order_id = ord and org_id = org_b and kind = 'expense' and project_id = prj) then raise exception 'FAIL buyer expense project'; end if;
  if exists (select 1 from public.finance_entries where order_id = ord and org_id = org_w and project_id is not null) then raise exception 'FAIL vendor entry got buyer project'; end if;
  checks := checks + 2;

  -- 6. anon has no access
  execute 'set local role anon';
  begin perform public.campaign_overview(camp); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL anon overview'; end if;
  checks := checks + 1;
  execute 'reset role';
  raise exception 'CAMPAIGNS B2B TESTS PASSED (% checks)', checks;
end $$;
