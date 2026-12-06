-- Departments, task templates with dependencies, attendance (M70). Always rolls back.
do $$
declare
  u_o uuid := gen_random_uuid(); u_w uuid := gen_random_uuid(); u_x uuid := gen_random_uuid();
  org uuid; org_x uuid; dep uuid; prj uuid; tpl uuid; n int; t1 uuid; t2 uuid; m int; checks int := 0; r record;
begin
  update public.feature_flags set enabled = true where key in ('auth.signup_open');
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_o, 'to@t.test', 'authenticated', 'authenticated', '{"full_name":"Owner"}', '00000000-0000-0000-0000-000000000000'),
    (u_w, 'tw@t.test', 'authenticated', 'authenticated', '{"full_name":"Worker"}', '00000000-0000-0000-0000-000000000000'),
    (u_x, 'tx@t.test', 'authenticated', 'authenticated', '{"full_name":"Stranger"}', '00000000-0000-0000-0000-000000000000');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_o, 'role', 'authenticated')::text, true);
  select (public.create_organization('Team Print', 'team-print', '{print_house}')).id into org;
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  select (public.create_organization('Other', 'team-other', '{print_house}')).id into org_x;
  execute 'reset role';
  insert into public.memberships(org_id, user_id, role_id) values (org, u_w, (select id from public.org_roles where org_id = org and key = 'production'));

  -- departments
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_o, 'role', 'authenticated')::text, true);
  insert into public.org_departments(org_id, name) values (org, 'ייצור') returning id into dep;
  perform public.set_member_department(org, u_w, dep);
  perform set_config('request.jwt.claims', json_build_object('sub', u_w, 'role', 'authenticated')::text, true);
  begin insert into public.org_departments(org_id, name) values (org, 'X'); raise exception 'FAIL worker made a department';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.set_member_department(org, u_w, null); raise exception 'FAIL worker moved himself';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  select count(*) into n from public.org_departments where org_id = org; if n <> 1 then raise exception 'FAIL worker reads departments'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  select count(*) into n from public.org_departments where org_id = org; if n <> 0 then raise exception 'FAIL stranger reads departments'; end if;
  begin perform public.set_member_department(org_x, u_w, dep); raise exception 'FAIL cross-org department';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  execute 'reset role';
  if (select department_id from public.memberships where org_id = org and user_id = u_w) <> dep then raise exception 'FAIL department not set'; end if;
  checks := checks + 1;

  -- templates: built-in per business type, apply with dependencies and due dates
  if (select count(distinct business_type) from public.task_templates where org_id is null) < 15 then raise exception 'FAIL built-in templates'; end if;
  if exists (select 1 from public.task_templates where cardinality(public.validate_task_steps(steps)) > 0) then raise exception 'FAIL invalid built-in'; end if;
  insert into public.projects(org_id, title, created_by) values (org, 'Job A', u_o) returning id into prj;
  select id into tpl from public.task_templates where org_id is null and business_type = 'print_house';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_w, 'role', 'authenticated')::text, true);
  begin perform public.apply_task_template(tpl, prj, '2027-01-03'); raise exception 'FAIL worker applied a template';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', u_o, 'role', 'authenticated')::text, true);
  if public.apply_task_template(tpl, prj, '2027-01-03') <> 7 then raise exception 'FAIL template tasks'; end if;
  execute 'reset role';
  select id into t1 from public.tasks where project_id = prj and sort = 0;
  select id into t2 from public.tasks where project_id = prj and sort = 1;
  if (select depends_on from public.tasks where id = t2) <> t1 or (select due_date from public.tasks where id = t2) <> '2027-01-04' then raise exception 'FAIL dependency/due'; end if;
  checks := checks + 1;
  begin update public.tasks set status = 'done' where id = t2; raise exception 'FAIL done before its dependency';
  exception when others then if sqlerrm not like 'blocked by:%' then raise exception 'FAIL wrong block: %', sqlerrm; end if; end;
  update public.tasks set status = 'done' where id = t1; update public.tasks set status = 'done' where id = t2;
  checks := checks + 1;
  -- a business template with a bad dependency is refused
  begin insert into public.task_templates(org_id, name, steps) values (org, 'Bad', '[{"title":"a","offset_days":0,"after":0}]'); raise exception 'FAIL bad template saved';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  checks := checks + 1;

  -- attendance
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_w, 'role', 'authenticated')::text, true);
  perform public.clock_in(org);
  begin perform public.clock_in(org); raise exception 'FAIL double clock-in'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.attendance_report(org, current_date, current_date); raise exception 'FAIL worker sees the report';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  execute 'reset role';
  update public.attendance set clock_in = now() - interval '90 minutes' where user_id = u_w;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_w, 'role', 'authenticated')::text, true);
  m := public.clock_out(org); if m not between 89 and 91 then raise exception 'FAIL minutes %', m; end if;
  begin perform public.clock_out(org); raise exception 'FAIL double clock-out'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  begin perform public.clock_in(org); raise exception 'FAIL stranger clocked in'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  select count(*) into n from public.attendance where org_id = org; if n <> 0 then raise exception 'FAIL stranger reads attendance'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_o, 'role', 'authenticated')::text, true);
  select * into r from public.attendance_report(org, (now() at time zone 'Asia/Jerusalem')::date - 1, (now() at time zone 'Asia/Jerusalem')::date + 1) where user_id = u_w;
  if r.minutes not between 89 and 91 or r.shifts <> 1 or r.open_now then raise exception 'FAIL report %', r; end if;
  execute 'reset role';
  checks := checks + 1;
  raise exception 'TEAM STRUCTURE TESTS PASSED (% checks)', checks;
end $$;
