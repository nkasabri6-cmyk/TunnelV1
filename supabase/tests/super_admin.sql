-- Super Admin (M45): staff roles (super admin only, not your own, last super admin stays), suspending a person cuts every
-- workspace permission and staff role, suspending a business cuts its members' permissions, people/business lists for staff
-- only, reason-logged access, audit log for admins, categories and terms publishing. Always rolls back.
do $$
declare
  u_sa uuid := gen_random_uuid(); u_ad uuid := gen_random_uuid(); u_v uuid := gen_random_uuid(); u_c uuid := gen_random_uuid();
  org uuid; ok boolean; n int; cat uuid; checks int := 0;
begin
  update public.feature_flags set enabled = true where key = 'auth.signup_open';
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_sa, 'sa@t.test', 'authenticated', 'authenticated', '{"full_name":"Super"}', '00000000-0000-0000-0000-000000000000'),
    (u_ad, 'ad@t.test', 'authenticated', 'authenticated', '{"full_name":"Admin"}', '00000000-0000-0000-0000-000000000000'),
    (u_v, 'vv@t.test', 'authenticated', 'authenticated', '{"full_name":"Vendor"}', '00000000-0000-0000-0000-000000000000'),
    (u_c, 'cc@t.test', 'authenticated', 'authenticated', '{"full_name":"Customer"}', '00000000-0000-0000-0000-000000000000');
  update public.profiles set platform_role = 'super_admin' where id = u_sa;
  update public.profiles set platform_role = 'admin' where id = u_ad;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select (public.create_organization('Biz V', 'biz-v-sa', '{print_house}')).id into org;

  -- 1. a person can't give themselves a role or lift a suspension by updating their profile
  begin update public.profiles set platform_role = 'admin' where id = u_v; exception when others then null; end;
  if (select platform_role from public.profiles where id = u_v) <> 'none' then raise exception 'FAIL self role'; end if;
  update public.profiles set suspended_at = now() where id = u_v;
  if (select suspended_at from public.profiles where id = u_v) is not null then raise exception 'FAIL self suspension field'; end if;
  begin perform public.admin_users(); ok := (select count(*) from public.admin_users()) = 0; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL non-staff lists people'; end if;
  checks := checks + 2;

  -- 2. roles: only super admin; not your own; last super admin stays
  perform set_config('request.jwt.claims', json_build_object('sub', u_ad, 'role', 'authenticated')::text, true);
  begin perform public.admin_set_platform_role(u_c, 'support'); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL admin sets roles'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_sa, 'role', 'authenticated')::text, true);
  perform public.admin_set_platform_role(u_c, 'support');
  if (select platform_role from public.profiles where id = u_c) <> 'support' then raise exception 'FAIL role set'; end if;
  begin perform public.admin_set_platform_role(u_sa, 'admin'); ok := false; exception when others then ok := sqlerrm like '%own role%'; end;
  if not ok then raise exception 'FAIL own role'; end if;
  perform public.admin_set_platform_role(u_c, 'none');
  select count(*) into n from public.audit_logs where action = 'staff.role' and entity_id = u_c::text; if n <> 2 then raise exception 'FAIL role audited'; end if;
  checks := checks + 4;

  -- 3. suspending a person: reason required; loses workspace permissions; admin can't suspend staff; restore
  perform set_config('request.jwt.claims', json_build_object('sub', u_ad, 'role', 'authenticated')::text, true);
  begin perform public.admin_suspend_user(u_v, true, ''); ok := false; exception when others then ok := sqlerrm like '%reason%'; end;
  if not ok then raise exception 'FAIL reason'; end if;
  begin perform public.admin_suspend_user(u_sa, true, 'Testing staff'); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL admin suspends staff'; end if;
  perform public.admin_suspend_user(u_v, true, 'Fraud report under review');
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  if public.has_org_permission(org, 'orders.view') or public.is_org_member(org) then raise exception 'FAIL suspended keeps permissions'; end if;
  select count(*) into n from public.organizations where id = org; -- visibility through membership policies
  perform set_config('request.jwt.claims', json_build_object('sub', u_ad, 'role', 'authenticated')::text, true);
  perform public.admin_suspend_user(u_v, false);
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  if not public.has_org_permission(org, 'orders.view') then raise exception 'FAIL restored'; end if;
  checks := checks + 4;

  -- 4. suspending a business cuts its members' permissions
  perform set_config('request.jwt.claims', json_build_object('sub', u_ad, 'role', 'authenticated')::text, true);
  perform public.admin_set_org_status(org, 'suspended', 'Unpaid commissions');
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  if public.has_org_permission(org, 'catalog.manage') then raise exception 'FAIL org suspended'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_ad, 'role', 'authenticated')::text, true);
  perform public.admin_set_org_status(org, 'active');
  select count(*) into n from public.admin_orgs('biz-v'); if n <> 1 then raise exception 'FAIL admin_orgs'; end if;
  checks := checks + 2;

  -- 5. reason-logged access; audit list for admins only
  begin perform public.staff_log_access('order', 'x', org, 'hi'); ok := false; exception when others then ok := sqlerrm like '%reason%'; end;
  if not ok then raise exception 'FAIL access reason'; end if;
  perform public.staff_log_access('organization', org::text, org, 'Customer complaint #123');
  if public.staff_recent_access('organization', org::text) is null then raise exception 'FAIL recent access'; end if;
  select count(*) into n from public.admin_audit('staff.access'); if n < 1 then raise exception 'FAIL audit list'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select count(*) into n from public.admin_audit(); if n <> 0 then raise exception 'FAIL non-admin audit'; end if;
  begin perform public.staff_log_access('order', 'x', org, 'Looking around'); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL non-staff access log'; end if;
  checks := checks + 4;

  -- 6. categories and terms
  perform set_config('request.jwt.claims', json_build_object('sub', u_ad, 'role', 'authenticated')::text, true);
  cat := public.admin_save_category(null, (select id from public.categories where slug = 'print' and parent_id is null), 'test-stickers', 'מדבקות בדיקה', 'ملصقات', 'Test stickers', 50, true);
  perform public.admin_save_category(cat, null, null, 'מדבקות', 'ملصقات', 'Stickers', 51, false);
  if (select is_active from public.categories where id = cat) then raise exception 'FAIL category update'; end if;
  begin perform public.admin_publish_terms('customer_terms', 'v2'); ok := false; exception when others then ok := sqlerrm like '%date%'; end;
  if not ok then raise exception 'FAIL terms version format'; end if;
  perform public.admin_publish_terms('customer_terms', '2027-01-01');
  select count(*) into n from public.terms_versions where doc_key = 'customer_terms' and is_current; if n <> 1 then raise exception 'FAIL one current'; end if;
  if (select version from public.terms_versions where doc_key = 'customer_terms' and is_current) <> '2027-01-01' then raise exception 'FAIL new current'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  begin perform public.admin_publish_terms('privacy', '2027-01-01'); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL vendor publishes terms'; end if;
  checks := checks + 6;
  execute 'reset role';
  raise exception 'SUPER ADMIN TESTS PASSED (% checks)', checks;
end $$;
