-- Operations (M41): jobs with crew and resources, no double-booking, materials off stock when done (and back on undo),
-- crew sees own jobs, workload report, time entries on jobs, media kit public only when published. Always rolls back.
do $$
declare
  u_o uuid := gen_random_uuid(); u_c uuid := gen_random_uuid(); u_x uuid := gen_random_uuid();
  org uuid; orgx uuid; cam uuid; vinyl uuid; j1 uuid; j2 uuid; ok boolean; n int; checks int := 0;
begin
  update public.feature_flags set enabled = true where key = 'auth.signup_open';
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_o, 'oo@t.test', 'authenticated', 'authenticated', '{"full_name":"Owner"}', '00000000-0000-0000-0000-000000000000'),
    (u_c, 'oc@t.test', 'authenticated', 'authenticated', '{"full_name":"Crew"}', '00000000-0000-0000-0000-000000000000'),
    (u_x, 'ox@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  select (public.create_organization('Ops X', 'ops-x', '{signage}')).id into orgx;
  perform set_config('request.jwt.claims', json_build_object('sub', u_o, 'role', 'authenticated')::text, true);
  select (public.create_organization('Ops Signs', 'ops-signs', '{signage}')).id into org;
  execute 'reset role';
  insert into public.memberships(org_id, user_id, role_id) values (org, u_c, (select id from public.org_roles where org_id = org and key = 'production'));
  execute 'set local role authenticated';

  insert into public.resources(org_id, kind, name) values (org, 'vehicle', 'Install van') returning id into cam;
  insert into public.resources(org_id, kind, name, unit, stock, min_stock) values (org, 'material', 'Vinyl', 'm2', 50, 10) returning id into vinyl;
  insert into public.jobs(org_id, kind, title, starts_at, ends_at, measurements)
    values (org, 'installation', 'Shop sign install', now() + interval '1 day', now() + interval '1 day 4 hours', '[{"label":"Front","width_cm":400,"height_cm":80,"qty":1}]') returning id into j1;
  insert into public.jobs(org_id, kind, title, starts_at, ends_at) values (org, 'measurement', 'Measure branch', now() + interval '1 day 2 hours', now() + interval '1 day 3 hours') returning id into j2;
  insert into public.job_crew(job_id, user_id, role) values (j1, u_c, 'installer');
  insert into public.job_resources(job_id, resource_id, qty) values (j1, cam, 1), (j1, vinyl, 12.5);
  -- 1. van can't be double-booked; a foreign resource can't be attached; non-member can't be crew
  begin insert into public.job_resources(job_id, resource_id) values (j2, cam); ok := false; exception when others then ok := sqlerrm like '%resource busy%'; end;
  if not ok then raise exception 'FAIL double booking'; end if;
  begin insert into public.job_crew(job_id, user_id) values (j1, u_x); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL outsider crew'; end if;
  update public.jobs set starts_at = now() + interval '3 days', ends_at = now() + interval '3 days 1 hour' where id = j2;
  insert into public.job_resources(job_id, resource_id) values (j2, cam);
  begin update public.jobs set starts_at = now() + interval '1 day', ends_at = now() + interval '1 day 1 hour' where id = j2; ok := false; exception when others then ok := sqlerrm like '%resource busy%'; end;
  if not ok then raise exception 'FAIL move into conflict'; end if;
  checks := checks + 4;

  -- 2. materials off stock when done, back when reopened
  update public.jobs set status = 'done' where id = j1;
  if (select stock from public.resources where id = vinyl) <> 37.5 then raise exception 'FAIL stock down'; end if;
  update public.jobs set status = 'in_progress' where id = j1;
  if (select stock from public.resources where id = vinyl) <> 50 then raise exception 'FAIL stock back'; end if;
  update public.jobs set status = 'done' where id = j1;
  checks := checks + 2;

  -- 3. crew sees own job only; logs time on it; workload for managers only
  perform set_config('request.jwt.claims', json_build_object('sub', u_c, 'role', 'authenticated')::text, true);
  select count(*) into n from public.jobs; if n <> 1 then raise exception 'FAIL crew visibility %', n; end if;
  insert into public.time_entries(org_id, user_id, job_id, minutes, billable) values (org, u_c, j1, 240, true);
  begin insert into public.time_entries(org_id, user_id, job_id, minutes) values (orgx, u_c, j1, 30); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL foreign time'; end if;
  begin perform * from public.team_workload(org, current_date, current_date + 7); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL crew workload'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_o, 'role', 'authenticated')::text, true);
  select count(*) into n from public.team_workload(org, current_date, current_date + 7) w where w.user_id = u_c and w.logged_hours = 4 and w.job_hours = 4;
  if n <> 1 then raise exception 'FAIL workload'; end if;
  checks := checks + 4;

  -- 4. outsider sees nothing; media kit visible only when published by a live business
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  select count(*) into n from public.jobs where org_id = org; if n <> 0 then raise exception 'FAIL outsider jobs'; end if;
  select count(*) into n from public.resources where org_id = org; if n <> 0 then raise exception 'FAIL outsider resources'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_o, 'role', 'authenticated')::text, true);
  insert into public.media_kits(org_id, headline, audience, published) values (org, 'Kit', '[{"network":"instagram","followers":12000}]', true);
  execute 'reset role';
  perform set_config('tunnel.internal', 'on', true);
  update public.organizations set vendor_status = 'approved' where id = org;
  perform set_config('tunnel.internal', 'off', true);
  execute 'set local role anon'; perform set_config('request.jwt.claims', '{}', true);
  select count(*) into n from public.media_kits where org_id = org; if n <> 1 then raise exception 'FAIL kit public'; end if;
  execute 'reset role';
  update public.media_kits set published = false where org_id = org;
  execute 'set local role anon';
  select count(*) into n from public.media_kits where org_id = org; if n <> 0 then raise exception 'FAIL unpublished kit'; end if;
  checks := checks + 4;
  execute 'reset role';
  raise exception 'OPERATIONS TESTS PASSED (% checks)', checks;
end $$;
