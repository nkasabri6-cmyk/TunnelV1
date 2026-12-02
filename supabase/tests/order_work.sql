-- Marketplace order → work (M21): who may start it, client linking, steps, idempotency, customer progress, isolation. Always rolls back.
do $$
declare
  u_v uuid := gen_random_uuid(); u_p uuid := gen_random_uuid(); u_b uuid := gen_random_uuid(); u_x uuid := gen_random_uuid();
  org_v uuid; org_b uuid; org_x uuid; ord uuid; ord_new uuid; prj uuid; prj2 uuid; r_prod uuid; tok text; t1 uuid;
  ok boolean; checks int := 0; prog jsonb;
begin
  update public.feature_flags set enabled = true where key = 'auth.signup_open';
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_v, 'v-work@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_p, 'p-work@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_b, 'b-work@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_x, 'x-work@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select (public.create_organization('Print W', 'print-w-work', '{print_house}')).id into org_v;
  select id into r_prod from public.org_roles where org_id = org_v and key = 'production';
  tok := (public.invite_member(org_v, 'p-work@t.test', r_prod)).token;
  perform set_config('request.jwt.claims', json_build_object('sub', u_p, 'role', 'authenticated', 'email', 'p-work@t.test')::text, true);
  perform public.accept_invitation(tok);
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  select (public.create_organization('Cafe W', 'cafe-w-work', '{customer}')).id into org_b;
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  select (public.create_organization('Other X', 'other-x-work', '{print_house}')).id into org_x;

  execute 'reset role';
  insert into public.orders(buyer_org_id, buyer_user_id, vendor_org_id, status, fulfillment, subtotal, vat_exempt, vat, total, commission_bps, commission, lead_days)
  values (org_b, u_b, org_v, 'accepted', 'pickup', 100000, false, 18000, 118000, 1000, 10000, 4) returning id into ord;
  insert into public.orders(buyer_org_id, buyer_user_id, vendor_org_id, status, fulfillment, subtotal, vat_exempt, vat, total, commission_bps, commission, lead_days)
  values (org_b, u_b, org_v, 'pending_vendor', 'pickup', 100000, false, 18000, 118000, 1000, 10000, 4) returning id into ord_new;
  execute 'set local role authenticated';

  -- production worker (no projects.manage) cannot start work
  perform set_config('request.jwt.claims', json_build_object('sub', u_p, 'role', 'authenticated')::text, true);
  begin perform public.start_order_work(ord, array['Print']); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL worker started work'; end if; checks := checks + 1;
  -- another business cannot
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  begin perform public.start_order_work(ord, array['Print']); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL other business started work'; end if; checks := checks + 1;
  -- the buyer cannot
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  begin perform public.start_order_work(ord, array['Print']); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL buyer started work'; end if; checks := checks + 1;

  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  begin perform public.start_order_work(ord_new, array['Print']); ok := false; exception when others then ok := sqlerrm like '%accept the order first%'; end;
  if not ok then raise exception 'FAIL work on an order not yet accepted'; end if; checks := checks + 1;
  begin perform public.start_order_work(ord, array[]::text[]); ok := false; exception when others then ok := sqlerrm like '%steps%'; end;
  if not ok then raise exception 'FAIL no steps accepted'; end if; checks := checks + 1;
  begin perform public.start_order_work(ord, array['A'], u_x); ok := false; exception when others then ok := sqlerrm like '%not a member%'; end;
  if not ok then raise exception 'FAIL outsider as manager'; end if; checks := checks + 1;

  prj := public.start_order_work(ord, array['Prepare file', ' Print ', '', 'Cut and pack']);
  if (select count(*) from public.tasks where project_id = prj) <> 3 then raise exception 'FAIL steps (blank skipped)'; end if; checks := checks + 1;
  if (select title from public.tasks where project_id = prj and sort = 2) <> 'Print' then raise exception 'FAIL step trimmed and ordered'; end if; checks := checks + 1;
  if (select order_id from public.projects where id = prj) <> ord then raise exception 'FAIL project linked to order'; end if; checks := checks + 1;
  if (select c.linked_org_id from public.projects p join public.contacts c on c.id = p.client_id where p.id = prj) <> org_b then raise exception 'FAIL client linked to buyer'; end if; checks := checks + 1;
  if (select source from public.contacts where org_id = org_v and linked_org_id = org_b) <> 'marketplace' then raise exception 'FAIL client source'; end if; checks := checks + 1;
  if not exists (select 1 from public.order_events where order_id = ord and note = 'work:started') then raise exception 'FAIL timeline event'; end if; checks := checks + 1;
  prj2 := public.start_order_work(ord, array['Again']);
  if prj2 <> prj or (select count(*) from public.projects where order_id = ord) <> 1 then raise exception 'FAIL not idempotent'; end if; checks := checks + 1;
  if (select count(*) from public.contacts where org_id = org_v and linked_org_id = org_b) <> 1 then raise exception 'FAIL duplicate client'; end if; checks := checks + 1;

  -- assign a step to the worker; he sees only it and can finish it
  select id into t1 from public.tasks where project_id = prj and sort = 2;
  update public.tasks set assignee_id = u_p where id = t1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_p, 'role', 'authenticated')::text, true);
  if (select count(*) from public.tasks where org_id = org_v) <> 1 then raise exception 'FAIL worker sees unassigned steps'; end if; checks := checks + 1;
  perform public.set_task_status(t1, 'done');

  -- customer sees progress, not tasks
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  prog := public.order_progress(ord);
  if (prog->>'total')::int <> 3 or (prog->>'done')::int <> 1 then raise exception 'FAIL customer progress %', prog; end if; checks := checks + 1;
  if (select count(*) from public.tasks where project_id = prj) <> 0 then raise exception 'FAIL customer sees internal tasks'; end if; checks := checks + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  if public.order_progress(ord) is not null then raise exception 'FAIL outsider sees progress'; end if; checks := checks + 1;

  raise exception 'ORDER WORK TESTS PASSED (% checks)', checks;
end $$;
