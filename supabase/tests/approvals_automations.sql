-- Approvals, automations and usage rights (M63). Always rolls back.
do $$
declare
  u_o uuid := gen_random_uuid(); u_e uuid := gen_random_uuid(); u_x uuid := gen_random_uuid();
  org uuid; org_x uuid; q uuid; q2 uuid; t uuid; doc uuid; m uuid; n int; checks int := 0; emp_role uuid;
begin
  update public.feature_flags set enabled = true where key = 'auth.signup_open';
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_o, 'ap-o@t.test', 'authenticated', 'authenticated', '{"full_name":"Owner"}', '00000000-0000-0000-0000-000000000000'),
    (u_e, 'ap-e@t.test', 'authenticated', 'authenticated', '{"full_name":"Employee"}', '00000000-0000-0000-0000-000000000000'),
    (u_x, 'ap-x@t.test', 'authenticated', 'authenticated', '{"full_name":"Outsider"}', '00000000-0000-0000-0000-000000000000');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_o, 'role', 'authenticated')::text, true);
  select (public.create_organization('Ap Agency', 'ap-agency', '{ad_agency}')).id into org;
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  select (public.create_organization('Ap Other', 'ap-other', '{ad_agency}')).id into org_x;
  execute 'reset role';
  select id into emp_role from public.org_roles where org_id = org and key = 'designer';
  insert into public.memberships(org_id, user_id, role_id) values (org, u_e, emp_role);

  -- employee asks; owner sees and is notified; employee can't decide; outsider sees nothing
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_e, 'role', 'authenticated')::text, true);
  q := public.request_approval(org, 'expense', 'Stock photos pack', 'For the spring campaign', 45000, null);
  q2 := public.request_approval(org, 'discount', '10% for client X', null, null, null);
  begin perform public.decide_approval(q, 'approved', null); raise exception 'FAIL employee decided'; exception when others then if sqlerrm not like '%forbidden%' then raise; end if; end;
  if (select count(*) from public.approval_requests) <> 2 then raise exception 'FAIL requester sees own'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  if exists (select 1 from public.approval_requests where org_id = org) then raise exception 'FAIL outsider sees'; end if;
  begin perform public.request_approval(org, 'other', 'Sneaky', null, null, null); raise exception 'FAIL outsider requests'; exception when others then if sqlerrm not like '%forbidden%' then raise; end if; end;
  begin perform public.decide_approval(q, 'approved', null); raise exception 'FAIL outsider decides'; exception when others then if sqlerrm not like '%forbidden%' then raise; end if; end;
  checks := checks + 5;
  perform set_config('request.jwt.claims', json_build_object('sub', u_o, 'role', 'authenticated')::text, true);
  begin perform public.decide_approval(q2, 'rejected', ''); raise exception 'FAIL reject without reason'; exception when others then if sqlerrm not like '%reason required%' then raise; end if; end;
  perform public.decide_approval(q, 'approved', 'OK, within budget');
  perform public.decide_approval(q2, 'rejected', 'Margin too low');
  begin perform public.decide_approval(q, 'rejected', 'x'); raise exception 'FAIL decided twice'; exception when others then if sqlerrm not like '%already decided%' then raise; end if; end;
  execute 'reset role';
  if (select status from public.approval_requests where id = q) <> 'approved' then raise exception 'FAIL approved'; end if;
  if not exists (select 1 from public.email_outbox where template_key = 'business.approval_requested' and to_user = u_o) then raise exception 'FAIL decider notified'; end if;
  if (select count(*) from public.email_outbox where template_key = 'business.approval_decided' and to_user = u_e) <> 2 then raise exception 'FAIL requester notified'; end if;
  if not exists (select 1 from public.audit_logs where entity = 'approval_request' and entity_id = q::text and action = 'approval.approved') then raise exception 'FAIL audit'; end if;
  checks := checks + 6;

  -- usage rights: designer (brand.manage) records; outsider can't read
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_e, 'role', 'authenticated')::text, true);
  insert into public.media_rights(org_id, title, media_kind, source, licensor, expires_on) values (org, 'Spring photo set', 'image', 'stock', 'Stock Co', current_date + 5) returning id into m;
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  if exists (select 1 from public.media_rights where id = m) then raise exception 'FAIL outsider reads rights'; end if;
  begin insert into public.media_rights(org_id, title, media_kind, source) values (org, 'x y', 'image', 'own'); raise exception 'FAIL outsider writes'; exception when insufficient_privilege then null; end;
  -- automations: only org.manage turns them on
  perform set_config('request.jwt.claims', json_build_object('sub', u_e, 'role', 'authenticated')::text, true);
  begin insert into public.org_automations(org_id, recipe) values (org, 'task_due'); raise exception 'FAIL employee configures'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', u_o, 'role', 'authenticated')::text, true);
  insert into public.org_automations(org_id, recipe, days) values (org, 'task_due', 2), (org, 'rights_expiring', 7), (org, 'invoice_overdue', 3), (org, 'approval_waiting', 1), (org, 'deal_idle', 5);
  execute 'reset role';
  insert into public.tasks(org_id, title, assignee_id, due_date) values (org, 'Send proofs', u_e, current_date + 1) returning id into t;
  insert into public.tasks(org_id, title, assignee_id, due_date) values (org, 'Far task', u_e, current_date + 20);
  checks := checks + 4;
  insert into public.approval_requests(org_id, kind, title, requested_by, created_at) values (org, 'other', 'Old waiting', u_e, now() - interval '3 days');
  insert into public.contacts(org_id, name) values (org, 'Idle client') returning id into m;
  insert into public.deals(org_id, contact_id, title, stage, created_by) values (org, m, 'Idle deal', 'new', u_o);
  set local session_replication_role = replica; update public.deals set updated_at = now() - interval '10 days' where title = 'Idle deal'; set local session_replication_role = origin;

  n := public.automations_run(current_date);
  if not exists (select 1 from public.email_outbox where template_key = 'business.automation' and to_user = u_e and payload->>'title' = 'Send proofs') then raise exception 'FAIL task due'; end if;
  if exists (select 1 from public.email_outbox where template_key = 'business.automation' and payload->>'title' = 'Far task') then raise exception 'FAIL far task'; end if;
  if not exists (select 1 from public.email_outbox where template_key = 'business.automation' and payload->>'recipe' = 'rights_expiring') then raise exception 'FAIL rights expiring'; end if;
  if not exists (select 1 from public.email_outbox where template_key = 'business.automation' and payload->>'title' = 'Old waiting') then raise exception 'FAIL approval waiting'; end if;
  if not exists (select 1 from public.email_outbox where template_key = 'business.automation' and payload->>'title' = 'Idle deal') then raise exception 'FAIL deal idle'; end if;
  if public.automations_run(current_date) <> 0 then raise exception 'FAIL repeated alerts'; end if;
  update public.org_automations set enabled = false where org_id = org;
  insert into public.tasks(org_id, title, assignee_id, due_date) values (org, 'After off', u_e, current_date);
  perform public.automations_run(current_date);
  if exists (select 1 from public.email_outbox where payload->>'title' = 'After off') then raise exception 'FAIL disabled recipe ran'; end if;
  checks := checks + 7;

  -- scheduler not callable by users
  execute 'set local role authenticated';
  begin perform public.automations_run(current_date); raise exception 'FAIL user runs'; exception when insufficient_privilege then null; end;
  execute 'reset role';
  checks := checks + 1;
  raise exception 'APPROVALS AUTOMATIONS TESTS PASSED (% checks)', checks;
end $$;
