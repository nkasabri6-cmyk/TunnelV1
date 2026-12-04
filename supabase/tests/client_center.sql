-- Client center (M43): pipeline (won deal turns a lead into a client), brands, activity log, contracts (send → sign by link,
-- text locked after signing, edits after sending void the link, renewals), service plans with usage (only the client approves),
-- portal (link replaces the old one, revoke, quotes decided by the client, contract signed in the portal, usage approval,
-- monthly report), and permissions (designer and outsiders see nothing; anon only through a valid token). Always rolls back.
do $$
declare
  u_o uuid := gen_random_uuid(); u_d uuid := gen_random_uuid(); u_x uuid := gen_random_uuid();
  org uuid; orgx uuid; lead uuid; cl uuid; br uuid; dl uuid; k1 uuid; k2 uuid; tok text; tok2 text; ptok text; ptok2 text; pl uuid; us uuid; q uuid;
  ok boolean; n int; v text; j jsonb; checks int := 0; m0 date := date_trunc('month', (now() at time zone 'Asia/Jerusalem'))::date;
begin
  update public.feature_flags set enabled = true where key = 'auth.signup_open';
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_o, 'co@t.test', 'authenticated', 'authenticated', '{"full_name":"Owner"}', '00000000-0000-0000-0000-000000000000'),
    (u_d, 'cd@t.test', 'authenticated', 'authenticated', '{"full_name":"Designer"}', '00000000-0000-0000-0000-000000000000'),
    (u_x, 'cx@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  select (public.create_organization('CC X', 'cc-x', '{ad_agency}')).id into orgx;
  perform set_config('request.jwt.claims', json_build_object('sub', u_o, 'role', 'authenticated')::text, true);
  select (public.create_organization('CC Agency', 'cc-agency', '{ad_agency}')).id into org;
  execute 'reset role';
  insert into public.memberships(org_id, user_id, role_id) values (org, u_d, (select id from public.org_roles where org_id = org and key = 'designer'));
  execute 'set local role authenticated';

  insert into public.contacts(org_id, kind, name, company, lead_stage, created_by) values (org, 'lead', 'Lead L', 'Shop L', 'new', u_o) returning id into lead;
  insert into public.contacts(org_id, kind, name, company, email, created_by) values (org, 'client', 'Client C', 'Chain C', 'c@example.test', u_o) returning id into cl;

  -- 1. pipeline: won deal converts the lead and logs it; foreign contact refused
  insert into public.deals(org_id, contact_id, title, value, stage) values (org, lead, 'Branding', 900000, 'proposal') returning id into dl;
  update public.deals set stage = 'won' where id = dl;
  if (select kind from public.contacts where id = lead) <> 'client' then raise exception 'FAIL lead converted'; end if;
  if (select closed_at from public.deals where id = dl) is null then raise exception 'FAIL closed_at'; end if;
  select count(*) into n from public.contact_activities where contact_id = lead and kind = 'system' and body like 'deal_won:%'; if n <> 1 then raise exception 'FAIL won logged'; end if;
  begin insert into public.contact_activities(org_id, contact_id, kind, body, created_by) values (org, cl, 'system', 'fake', u_o); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL fake system entry'; end if;
  begin insert into public.deals(org_id, contact_id, title) values (orgx, cl, 'x'); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL foreign deal'; end if;
  checks := checks + 5;

  -- 2. brands: color format, brand must belong to the contract's client
  insert into public.client_brands(org_id, contact_id, name, colors) values (org, cl, 'Brand B', '{#351E28,#D7EFFF}') returning id into br;
  begin insert into public.client_brands(org_id, contact_id, name, colors) values (org, cl, 'Bad', '{red}'); ok := false; exception when others then ok := sqlerrm like '%invalid color%'; end;
  if not ok then raise exception 'FAIL color'; end if;
  begin insert into public.contracts(org_id, contact_id, brand_id, title, terms, starts_on) values (org, lead, br, 'X', 'Terms terms terms', current_date); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL brand of other client'; end if;
  checks := checks + 2;

  -- 3. contracts: can't forge status; send → public get → sign; locked afterwards
  insert into public.contracts(org_id, contact_id, brand_id, title, terms, starts_on, ends_on, monthly_fee, status, signed_name)
    values (org, cl, br, 'Retainer 2027', 'Monthly social media management, 12 posts and 4 reels.', current_date - 350, current_date + 15, 800000, 'signed', 'forged') returning id into k1;
  if (select status from public.contracts where id = k1) <> 'draft' or (select signed_name from public.contracts where id = k1) is not null then raise exception 'FAIL forged status'; end if;
  tok := public.contract_send(k1);
  execute 'set local role anon';
  j := public.contract_public_get(tok);
  if j->>'title' <> 'Retainer 2027' or j->>'business' <> 'CC Agency' then raise exception 'FAIL public get'; end if;
  if public.contract_public_get('ct_wrong') is not null then raise exception 'FAIL wrong token'; end if;
  begin perform public.contract_public_sign(tok, 'Client C', false); ok := false; exception when others then ok := sqlerrm like '%consent%'; end;
  if not ok then raise exception 'FAIL consent required'; end if;
  if public.contract_public_sign(tok, 'Client C', true, 'sign', 'test-agent') <> 'signed' then raise exception 'FAIL sign'; end if;
  begin perform public.contract_public_sign(tok, 'Client C', true); ok := false; exception when others then ok := sqlerrm like '%not open%'; end;
  if not ok then raise exception 'FAIL sign twice'; end if;
  select count(*) into n from public.contracts; if n <> 0 then raise exception 'FAIL anon reads contracts'; end if;
  execute 'reset role'; execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_o, 'role', 'authenticated')::text, true);
  if (select signed_meta->>'terms_hash' from public.contracts where id = k1) <> encode(sha256(convert_to('Monthly social media management, 12 posts and 4 reels.', 'UTF8')), 'hex') then raise exception 'FAIL terms hash'; end if;
  begin update public.contracts set terms = 'Changed after signing — not allowed' where id = k1; ok := false; exception when others then ok := sqlerrm like '%locked%'; end;
  if not ok then raise exception 'FAIL locked'; end if;
  checks := checks + 8;

  -- 4. editing a sent contract voids the link; renewals list and renew
  insert into public.contracts(org_id, contact_id, title, terms, starts_on) values (org, cl, 'Shoot day', 'One shoot day in Haifa, 8 hours.', current_date) returning id into k2;
  tok2 := public.contract_send(k2);
  update public.contracts set terms = 'One shoot day in Haifa, 10 hours.' where id = k2;
  if (select status from public.contracts where id = k2) <> 'draft' then raise exception 'FAIL edit voids link'; end if;
  execute 'set local role anon';
  if public.contract_public_get(tok2) is not null then raise exception 'FAIL old link dead'; end if;
  execute 'reset role'; execute 'set local role authenticated';
  select count(*) into n from public.contracts_to_renew(org) where id = k1 and not renewed; if n <> 1 then raise exception 'FAIL to renew'; end if;
  perform public.contract_renew(k1);
  select count(*) into n from public.contracts where renewed_from = k1 and status = 'draft' and starts_on = current_date + 16; if n <> 1 then raise exception 'FAIL renewed draft'; end if;
  begin perform public.contract_renew(k1); ok := false; exception when others then ok := sqlerrm like '%already renewed%'; end;
  if not ok then raise exception 'FAIL renew twice'; end if;
  checks := checks + 5;

  -- 5. service plan: items validated; usage summary with overage; staff can't mark approved
  begin insert into public.service_plans(org_id, contact_id, title, items, starts_on) values (org, cl, 'Bad', '[{"key":"Posts","label":"x","qty":1}]', current_date); ok := false; exception when others then ok := sqlerrm like '%invalid plan item%'; end;
  if not ok then raise exception 'FAIL plan item'; end if;
  insert into public.service_plans(org_id, contact_id, brand_id, contract_id, title, monthly_fee, items, starts_on)
    values (org, cl, br, k1, 'Social retainer', 800000, '[{"key":"posts","label":"Posts","qty":12},{"key":"reels","label":"Reels","qty":4}]', m0) returning id into pl;
  insert into public.plan_usage(org_id, plan_id, month, item_key, qty, status, created_by) values
    (org, pl, m0, 'posts', 10, 'done', u_o), (org, pl, m0, 'reels', 3, 'done', u_o), (org, pl, m0, 'reels', 2, 'pending', u_o);
  select id into us from public.plan_usage where plan_id = pl and item_key = 'posts';
  if (select overage from public.plan_usage_summary(pl, m0) where item_key = 'reels') <> 1 or (select remaining from public.plan_usage_summary(pl, m0) where item_key = 'posts') <> 2 then raise exception 'FAIL usage summary'; end if;
  begin update public.plan_usage set status = 'approved' where id = us; ok := false; exception when others then ok := sqlerrm like '%only the client%'; end;
  if not ok then raise exception 'FAIL staff approve'; end if;
  begin insert into public.plan_usage(org_id, plan_id, month, item_key, status, approved_by_name, approved_at, created_by) values (org, pl, m0, 'posts', 'approved', 'Me', now(), u_o); ok := false; exception when others then ok := sqlerrm like '%only the client%'; end;
  if not ok then raise exception 'FAIL staff pre-approve'; end if;
  begin insert into public.plan_usage(org_id, plan_id, month, item_key, created_by) values (org, pl, m0, 'stories', u_o); ok := false; exception when others then ok := sqlerrm like '%unknown plan item%'; end;
  if not ok then raise exception 'FAIL unknown item'; end if;
  checks := checks + 5;

  -- 6. portal: new link replaces the old; client sees quotes, contracts, plans; decides a quote; approves usage; report
  insert into public.biz_documents(org_id, kind, client_id, status, items, valid_until, created_by)
    values (org, 'quote', cl, 'sent', '[{"description":"Launch video","qty":1,"unit_price":500000}]', current_date + 10, u_o) returning id into q;
  insert into public.biz_documents(org_id, kind, client_id, status, items, created_by) values (org, 'quote', cl, 'draft', '[{"description":"Hidden draft","qty":1,"unit_price":1}]', u_o);
  ptok := public.portal_create_link(cl);
  ptok2 := public.portal_create_link(cl);
  execute 'set local role anon';
  begin perform public.portal_get(ptok); ok := false; exception when others then ok := sqlerrm like '%invalid link%'; end;
  if not ok then raise exception 'FAIL old portal link'; end if;
  j := public.portal_get(ptok2);
  if jsonb_array_length(j->'quotes') <> 1 or j->'business'->>'name' <> 'CC Agency' or jsonb_array_length(j->'plans') <> 1 then raise exception 'FAIL portal content %', j; end if;
  if jsonb_array_length(j->'plans'->0->'waiting') <> 2 then raise exception 'FAIL waiting approvals'; end if;
  if public.portal_quote_decide(ptok2, q, 'accepted', 'Client C') <> 'accepted' then raise exception 'FAIL quote decide'; end if;
  begin perform public.portal_quote_decide(ptok2, q, 'rejected', 'Client C'); ok := false; exception when others then ok := sqlerrm like '%already decided%'; end;
  if not ok then raise exception 'FAIL decide twice'; end if;
  if public.portal_usage_approve(ptok2, us, 'Client C') <> 'approved' then raise exception 'FAIL usage approve'; end if;
  j := public.portal_report(ptok2, m0);
  if (j->'plans'->0->'items'->0->>'approved')::numeric <> 10 then raise exception 'FAIL report usage %', j->'plans'; end if;
  begin perform public.client_report(cl, m0); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL anon client_report'; end if;
  execute 'reset role'; execute 'set local role authenticated';
  if (select status from public.biz_documents where id = q) <> 'accepted' then raise exception 'FAIL quote accepted'; end if;
  begin update public.plan_usage set status = 'done' where id = us; ok := false; exception when others then ok := sqlerrm like '%approved by the client%'; end;
  if not ok then raise exception 'FAIL approved locked'; end if;
  perform public.portal_revoke(cl);
  execute 'set local role anon';
  begin perform public.portal_get(ptok2); ok := false; exception when others then ok := sqlerrm like '%invalid link%'; end;
  if not ok then raise exception 'FAIL revoked'; end if;
  execute 'reset role'; execute 'set local role authenticated';
  checks := checks + 11;

  -- 7. permissions: designer sees plans (projects.view) but not deals/contracts; outsider nothing
  perform set_config('request.jwt.claims', json_build_object('sub', u_d, 'role', 'authenticated')::text, true);
  select count(*) into n from public.deals; if n <> 0 then raise exception 'FAIL designer deals'; end if;
  select count(*) into n from public.contracts; if n <> 0 then raise exception 'FAIL designer contracts'; end if;
  select count(*) into n from public.service_plans; if n <> 1 then raise exception 'FAIL designer sees plan'; end if;
  begin perform public.portal_create_link(cl); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL designer portal'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  select count(*) into n from public.client_brands; if n <> 0 then raise exception 'FAIL outsider brands'; end if;
  begin perform public.client_report(cl, m0); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL outsider report'; end if;
  begin perform public.contract_send(k2); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL outsider send'; end if;
  checks := checks + 7;
  execute 'reset role';
  raise exception 'CLIENT CENTER TESTS PASSED (% checks)', checks;
end $$;
