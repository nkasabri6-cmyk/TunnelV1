-- Business applications: apply without an account, staff review, one-time invite, redeem by the applicant only,
-- store stays unpublished until its own review. Always rolls back.
do $$
declare ok boolean; checks int := 0; app uuid; app2 uuid; tok text; tok2 text; admin_id uuid := gen_random_uuid();
  applicant uuid := gen_random_uuid(); stranger uuid := gen_random_uuid(); org public.organizations; cat uuid; n int;
  info record;
begin
  update public.feature_flags set enabled = false where key = 'auth.signup_open';
  select id into cat from public.categories where parent_id is null order by sort limit 1;
  insert into public.early_access(email) values ('ba-admin@t.test'), ('ba-stranger@t.test');
  insert into auth.users(id, email, aud, role, instance_id) values
    (admin_id, 'ba-admin@t.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
    (stranger, 'ba-stranger@t.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000');
  update public.profiles set platform_role = 'admin' where id = admin_id;

  -- 1. anonymous applicant
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  execute 'set local role anon';
  app := public.submit_business_application('Studio Test', 'Dana Test', 'Dana@BA.test', '050-111-2233', '{graphic_designer}', array[cat],
    'Haifa', null, 'We design', 'licensed_dealer', '123456789', 'he');
  checks := checks + 1;
  begin perform public.submit_business_application('Studio Test 2', 'Dana Test', 'dana@ba.test', '050-111-2233', '{graphic_designer}', array[cat],
    null, null, null, 'licensed_dealer', '123456789', 'he'); ok := false;
  exception when others then ok := sqlerrm like '%already open%'; end;
  if not ok then raise exception 'FAIL duplicate live application'; end if; checks := checks + 1;
  begin perform public.submit_business_application('Cust', 'X Y', 'c@ba.test', '050-111-2233', '{customer}', '{}', null, null, null, 'licensed_dealer', '123456789', 'he'); ok := false;
  exception when others then ok := true; end;
  if not ok then raise exception 'FAIL customer type accepted as business'; end if; checks := checks + 1;
  begin perform public.submit_business_application('NoTax', 'X Y', 'n@ba.test', '050-111-2233', '{print_house}', '{}', null, null, null, null, null, 'he'); ok := false;
  exception when others then ok := true; end;
  if not ok then raise exception 'FAIL missing tax id accepted'; end if; checks := checks + 1;
  -- anon cannot read applications, cannot review
  begin select count(*) into n from public.business_applications; ok := n = 0; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL anon reads applications'; end if; checks := checks + 1;
  begin perform public.review_business_application(app, 'approved', null); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL anon approves'; end if; checks := checks + 1;
  execute 'reset role';

  -- 2. the applicant cannot sign up yet (not invited), a regular user cannot approve
  begin insert into auth.users(id, email, aud, role, instance_id) values (applicant, 'dana@ba.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'); ok := false;
  exception when others then ok := sqlerrm like '%signup closed%'; end;
  if not ok then raise exception 'FAIL applicant signed up before invite'; end if; checks := checks + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', stranger, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin perform public.review_business_application(app, 'approved', null); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL user approves'; end if;
  begin perform public.issue_business_invite(app); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL user issues invite'; end if;
  select count(*) into n from public.business_applications; if n <> 0 then raise exception 'FAIL user reads applications'; end if;
  checks := checks + 3;
  execute 'reset role';

  -- 3. staff: assign, note, reject needs note, invite only after approval
  perform set_config('request.jwt.claims', json_build_object('sub', admin_id, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.business_applications; if n <> 1 then raise exception 'FAIL admin list'; end if;
  perform public.assign_business_application(app, admin_id);
  if (select status from public.business_applications where id = app) <> 'in_review' then raise exception 'FAIL assign moves to review'; end if;
  begin perform public.assign_business_application(app, stranger); ok := false; exception when others then ok := sqlerrm like '%staff%'; end;
  if not ok then raise exception 'FAIL non-staff assignee'; end if;
  perform public.note_business_application(app, 'Called, portfolio looks good');
  begin perform public.review_business_application(app, 'needs_info', ' '); ok := false; exception when others then ok := sqlerrm like '%note is required%'; end;
  if not ok then raise exception 'FAIL needs_info without note'; end if;
  begin perform public.issue_business_invite(app); ok := false; exception when others then ok := sqlerrm like '%approve%'; end;
  if not ok then raise exception 'FAIL invite before approval'; end if;
  perform public.review_business_application(app, 'approved', null);
  tok := public.issue_business_invite(app);
  if char_length(tok) <> 64 or (select invite_hash from public.business_applications where id = app) = tok then raise exception 'FAIL token stored in clear'; end if;
  -- resend: the old link stops working
  tok2 := public.issue_business_invite(app);
  if (select invites_sent from public.business_applications where id = app) <> 2 then raise exception 'FAIL resend count'; end if;
  select count(*) into n from public.business_application_events where application_id = app;
  if n < 6 then raise exception 'FAIL history (% events)', n; end if;
  checks := checks + 8;
  execute 'reset role';

  -- 4. invite info (anon): only name, masked email, validity
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  execute 'set local role anon';
  select * into info from public.business_invite_info(tok);
  if info.valid is not null then raise exception 'FAIL old token still known'; end if;
  select * into info from public.business_invite_info(tok2);
  if not info.valid or info.email_hint not like 'da•••@ba.test' then raise exception 'FAIL invite info %', info; end if;
  select * into info from public.business_invite_info('x'); if info.valid is not null then raise exception 'FAIL junk token'; end if;
  checks := checks + 3;
  execute 'reset role';

  -- 5. invited email may now create an account; another account cannot redeem the link
  insert into auth.users(id, email, aud, role, instance_id, raw_user_meta_data) values (applicant, 'dana@ba.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000', '{"phone":"050-111-2233"}');
  if (select phone from public.profiles where id = applicant) <> '050-111-2233' then raise exception 'FAIL phone saved at sign-up'; end if;
  checks := checks + 2;
  perform set_config('request.jwt.claims', json_build_object('sub', stranger, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin perform public.accept_business_invite(tok2, 'stolen-studio'); ok := false; exception when others then ok := sqlerrm like '%another email%'; end;
  if not ok then raise exception 'FAIL stranger redeems'; end if; checks := checks + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', applicant, 'role', 'authenticated')::text, true);
  begin perform public.accept_business_invite(tok, 'studio-test'); ok := false; exception when others then ok := sqlerrm like '%invalid%'; end;
  if not ok then raise exception 'FAIL old token redeems'; end if;
  org := public.accept_business_invite(tok2, 'studio-test');
  if org.vendor_status <> 'pending' then raise exception 'FAIL store published without review'; end if;
  if not public.has_org_permission(org.id, '*') then raise exception 'FAIL applicant not owner'; end if;
  if not exists (select 1 from public.vendor_applications where org_id = org.id and status = 'pending') then raise exception 'FAIL store review not queued'; end if;
  if public.is_public_vendor(org.id) then raise exception 'FAIL store public before approval'; end if;
  begin perform public.accept_business_invite(tok2, 'studio-test-2'); ok := false; exception when others then ok := sqlerrm like '%invalid%'; end;
  if not ok then raise exception 'FAIL link used twice'; end if;
  checks := checks + 6;
  execute 'reset role';

  -- 6. suspending the application takes the store offline
  perform set_config('request.jwt.claims', json_build_object('sub', admin_id, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  perform public.review_business_application(app, 'suspended', 'Complaints');
  execute 'reset role';
  if (select vendor_status from public.organizations where id = org.id) <> 'suspended' then raise exception 'FAIL suspend'; end if;
  checks := checks + 1;

  raise exception 'BUSINESS APPLICATION TESTS PASSED (% checks)', checks;
end $$;
