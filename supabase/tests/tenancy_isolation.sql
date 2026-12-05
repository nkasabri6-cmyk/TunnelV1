-- Multi-tenant isolation & permission tests (28 checks).
-- One DO block that ALWAYS ends in an exception, so every row it creates is rolled back.
-- Success = error message "TUNNEL TESTS PASSED (n checks)". Any other message is a failure.
-- Run: paste into the Supabase SQL editor, or `psql "$DATABASE_URL" -f supabase/tests/tenancy_isolation.sql`
do $$
declare
  ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); uc uuid := gen_random_uuid();
  org_a uuid; org_b uuid; role_designer uuid; role_owner_a uuid; inv_token text; app_id uuid;
  cat_bc uuid; n int; ok boolean; checks int := 0;
begin
  update public.feature_flags set enabled = true where key = 'auth.signup_open'; -- test users (rolled back)
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id)
  values (ua, 'test-a@tunnel.test', 'authenticated', 'authenticated', '{"full_name":"A","locale":"he"}', '00000000-0000-0000-0000-000000000000'),
         (ub, 'test-b@tunnel.test', 'authenticated', 'authenticated', '{"full_name":"B","locale":"ar"}', '00000000-0000-0000-0000-000000000000'),
         (uc, 'test-c@tunnel.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  select id into cat_bc from public.categories where slug = 'business-cards';
  if (select locale from public.profiles where id = ub) <> 'ar' then raise exception 'FAIL profile trigger locale'; end if;
  checks := checks + 1;

  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select (public.create_organization('Studio A', 'studio-a', '{print_house}')).id into org_a;
  select id into role_designer from public.org_roles where org_id = org_a and key = 'designer';
  select id into role_owner_a from public.org_roles where org_id = org_a and key = 'owner';
  if not public.has_org_permission(org_a, 'finance.view') then raise exception 'FAIL owner lacks permission'; end if;
  checks := checks + 1;

  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  select (public.create_organization('Agency B', 'agency-b', '{ad_agency}')).id into org_b;
  select count(*) into n from public.organizations where id = org_a;
  if n <> 0 then raise exception 'FAIL B sees org A'; end if;
  select count(*) into n from public.org_roles where org_id = org_a;
  if n <> 0 then raise exception 'FAIL B sees org A roles'; end if;
  select count(*) into n from public.memberships where org_id = org_a;
  if n <> 0 then raise exception 'FAIL B sees org A members'; end if;
  select count(*) into n from public.audit_logs where org_id = org_a;
  if n <> 0 then raise exception 'FAIL B sees org A audit'; end if;
  select count(*) into n from public.profiles where id = ua;
  if n <> 0 then raise exception 'FAIL B sees profile A'; end if;
  checks := checks + 5;

  begin perform public.invite_member(org_a, 'x@tunnel.test', role_designer); ok := false;
  exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL B invited into A'; end if;
  checks := checks + 1;

  begin update public.organizations set vendor_status = 'approved' where id = org_b; ok := false;
  exception when others then ok := true; end;
  if not ok then raise exception 'FAIL vendor self-approval'; end if;
  begin update public.profiles set platform_role = 'super_admin' where id = ub; ok := false;
  exception when others then ok := true; end;
  if not ok then raise exception 'FAIL platform role escalation'; end if;
  checks := checks + 2;

  begin insert into public.memberships(org_id, user_id, role_id) values (org_a, ub, role_owner_a); ok := false;
  exception when others then ok := true; end;
  if not ok then raise exception 'FAIL direct membership insert'; end if;
  begin perform public.log_audit(org_a, 'x', 'x', 'x', '{}'); ok := false;
  exception when others then ok := sqlerrm like '%permission denied%'; end;
  if not ok then raise exception 'FAIL log_audit callable'; end if;
  checks := checks + 2;

  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  select token into inv_token from public.invite_member(org_a, 'TEST-B@tunnel.test', role_designer);

  perform set_config('request.jwt.claims', json_build_object('sub', uc, 'role', 'authenticated')::text, true);
  begin perform public.accept_invitation(inv_token); ok := false;
  exception when others then ok := sqlerrm like '%different email%'; end;
  if not ok then raise exception 'FAIL wrong user accepted invitation'; end if;
  checks := checks + 1;

  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  perform public.accept_invitation(inv_token);
  if not public.is_org_member(org_a) then raise exception 'FAIL accept'; end if;
  if public.has_org_permission(org_a, 'finance.view') then raise exception 'FAIL designer sees finance'; end if;
  if not public.has_org_permission(org_a, 'projects.view') then raise exception 'FAIL designer projects'; end if;
  select count(*) into n from public.invitations where org_id = org_a;
  if n <> 0 then raise exception 'FAIL designer reads invitations'; end if;
  checks := checks + 4;

  begin perform public.change_member_role(org_a, ub, role_owner_a); ok := false;
  exception when others then ok := true; end;
  if not ok then raise exception 'FAIL designer self-promotion'; end if;
  checks := checks + 1;

  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  begin perform public.remove_member(org_a, ua); ok := false;
  exception when others then ok := sqlerrm like '%at least one owner%'; end;
  if not ok then raise exception 'FAIL last owner removed'; end if;
  checks := checks + 1;

  begin
    perform public.submit_vendor_application(org_a, jsonb_build_object(
      'legal_entity','licensed_dealer','legal_name','Studio A','tax_id','123456789','owner_name','A',
      'contact_email','a@tunnel.test','contact_phone','0501234567','business_types', jsonb_build_array('print_house'),
      'category_ids', jsonb_build_array(cat_bc), 'accept_terms', true));
    ok := false;
  exception when others then ok := sqlerrm like '%invalid tax id%'; end;
  if not ok then raise exception 'FAIL bad tax id accepted'; end if;
  select id into app_id from public.submit_vendor_application(org_a, jsonb_build_object(
      'legal_entity','licensed_dealer','legal_name','Studio A','tax_id','123456782','owner_name','A',
      'contact_email','a@tunnel.test','contact_phone','0501234567','business_types', jsonb_build_array('print_house'),
      'category_ids', jsonb_build_array(cat_bc), 'accept_terms', true));
  if (select vendor_status from public.organizations where id = org_a) <> 'pending' then raise exception 'FAIL pending'; end if;
  checks := checks + 2;

  begin perform public.review_vendor_application(app_id, 'approved', null); ok := false;
  exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL non-staff review'; end if;
  checks := checks + 1;

  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  select count(*) into n from public.vendor_applications where org_id = org_a;
  if n <> 0 then raise exception 'FAIL designer reads vendor application'; end if;
  checks := checks + 1;
  execute 'reset role'; if public.resolve_commission_bps(org_a, cat_bc) <> 1000 then raise exception 'FAIL commission'; end if; execute 'set local role authenticated';
  checks := checks + 1;

  -- platform admin (assigned server-side) can approve
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  update public.profiles set platform_role = 'admin' where id = uc;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', uc, 'role', 'authenticated')::text, true);
  perform public.review_vendor_application(app_id, 'approved', null);
  if (select vendor_status from public.organizations where id = org_a) <> 'approved' then raise exception 'FAIL admin approve'; end if;
  checks := checks + 1;

  execute 'reset role';
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  select count(*) into n from public.categories;
  if n < 100 then raise exception 'FAIL anon categories (%)', n; end if;
  select count(*) into n from public.organizations;
  if n <> 0 then raise exception 'FAIL anon sees orgs'; end if;
  begin perform public.create_organization('x', 'xx', '{customer}'); ok := false;
  exception when others then ok := sqlerrm like '%permission denied%'; end;
  if not ok then raise exception 'FAIL anon rpc'; end if;
  checks := checks + 3;

  execute 'reset role';
  raise exception 'TUNNEL TESTS PASSED (% checks)', checks;
end $$;
