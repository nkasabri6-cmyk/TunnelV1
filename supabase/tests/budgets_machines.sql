-- Project budgets and machine assignment (M64). Always rolls back.
do $$
declare u_o uuid := gen_random_uuid(); u_x uuid := gen_random_uuid(); org uuid; org_x uuid; pr uuid; m1 uuid; m2 uuid; j1 uuid; j2 uuid; j3 uuid; r record; n text; checks int := 0;
begin
  update public.feature_flags set enabled = true where key = 'auth.signup_open';
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_o, 'bm-o@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_x, 'bm-x@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_o, 'role', 'authenticated')::text, true);
  select (public.create_organization('BM Print', 'bm-print', '{print_house}')).id into org;
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  select (public.create_organization('BM Other', 'bm-other', '{print_house}')).id into org_x;
  execute 'reset role';
  insert into public.projects(org_id, title, created_by) values (org, 'Launch film', u_o) returning id into pr;
  insert into public.resources(org_id, kind, name) values (org, 'machine', 'Indigo') returning id into m1;
  insert into public.resources(org_id, kind, name) values (org, 'machine', 'Offset') returning id into m2;
  insert into public.jobs(org_id, kind, title, starts_at, ends_at, created_by) values
    (org, 'production_run', 'Run A', now() + interval '1 day', now() + interval '1 day 3 hours', u_o) returning id into j1;
  insert into public.jobs(org_id, kind, title, starts_at, ends_at, created_by) values
    (org, 'production_run', 'Run B', now() + interval '1 day 1 hour', now() + interval '1 day 2 hours', u_o) returning id into j2;
  insert into public.jobs(org_id, kind, title, starts_at, ends_at, created_by) values
    (org, 'production_run', 'Run C', now() + interval '1 day 1 hour', now() + interval '1 day 2 hours', u_o) returning id into j3;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_o, 'role', 'authenticated')::text, true);
  -- budget lines and actuals
  insert into public.project_budget_lines(org_id, project_id, category, label, planned) values (org, pr, 'media', 'Meta ads', 500000), (org, pr, 'set', 'Set build', 200000);
  execute 'reset role';
  insert into public.finance_entries(org_id, kind, amount, entry_date, category, project_id, created_by) values
    (org, 'expense', 320000, current_date, 'advertising', pr, u_o), (org, 'expense', 260000, current_date, 'materials', pr, u_o), (org, 'expense', 40000, current_date, 'rent', pr, u_o);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_o, 'role', 'authenticated')::text, true);
  select * into r from public.project_budget(pr) where category = 'media'; if r.planned <> 500000 or r.actual <> 320000 then raise exception 'FAIL media % %', r.planned, r.actual; end if;
  select * into r from public.project_budget(pr) where category = 'set'; if r.actual <> 260000 then raise exception 'FAIL set over'; end if;
  select * into r from public.project_budget(pr) where category = 'location'; if r.line_id is not null or r.actual <> 40000 then raise exception 'FAIL unplanned'; end if;
  checks := checks + 3;
  -- another business: nothing
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  if exists (select 1 from public.project_budget(pr)) then raise exception 'FAIL other business budget'; end if;
  if exists (select 1 from public.project_budget_lines where project_id = pr) then raise exception 'FAIL other reads lines'; end if;
  begin insert into public.project_budget_lines(org_id, project_id, category, label, planned) values (org_x, pr, 'set', 'Sneaky', 1); raise exception 'FAIL cross-project line'; exception when insufficient_privilege then null; end;
  begin perform public.assign_machine(j1); raise exception 'FAIL other assigns'; exception when others then if sqlerrm not like '%forbidden%' then raise; end if; end;
  checks := checks + 4;
  -- machines: A then B overlap → different machines; C overlaps both → refused
  perform set_config('request.jwt.claims', json_build_object('sub', u_o, 'role', 'authenticated')::text, true);
  n := public.assign_machine(j1);
  if public.assign_machine(j2) = n then raise exception 'FAIL same machine for overlapping runs'; end if;
  begin perform public.assign_machine(j3); raise exception 'FAIL all busy'; exception when others then if sqlerrm not like '%no free machine%' then raise; end if; end;
  begin perform public.assign_machine(j1); raise exception 'FAIL twice'; exception when others then if sqlerrm not like '%already assigned%' then raise; end if; end;
  checks := checks + 3;
  execute 'reset role';
  raise exception 'BUDGETS MACHINES TESTS PASSED (% checks)', checks;
end $$;
