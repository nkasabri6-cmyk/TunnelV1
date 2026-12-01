-- Offerings / publishing / public visibility tests. Always rolls back.
do $$
declare
  ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); staff uuid := gen_random_uuid();
  org_a uuid; org_b uuid; app_id uuid; cat uuid; off_id uuid; role_designer uuid; n int; ok boolean; checks int := 0; r jsonb;
  cfg jsonb := '{"pricing":{"mode":"configurable","unit":"piece","setup_fee":2500,"tiers":[{"min_qty":100,"unit_price":40}],"quantity":{"min":100,"max":1000,"step":50}},
                 "options":[{"key":"paper","type":"select","required":true,"label":{"he":"נייר"},"choices":[{"value":"350g","label":{"he":"350"}}]}]}';
begin
  update public.feature_flags set enabled = true where key = 'auth.signup_open'; -- test users (rolled back)
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (ua, 'v-a@tunnel.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (ub, 'v-b@tunnel.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (staff, 'staff@tunnel.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  update public.profiles set platform_role = 'admin' where id = staff;
  select id into cat from public.categories where slug = 'business-cards';

  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select (public.create_organization('Print A', 'print-a', '{print_house}')).id into org_a;

  -- draft insert allowed before approval, publish is not
  insert into public.offerings(org_id, category_id, slug, title, config, created_by)
    values (org_a, cat, 'cards', 'כרטיסי ביקור', cfg, ua) returning id into off_id;
  if (select price_from from public.offerings where id = off_id) <> 6500 then raise exception 'FAIL price_from'; end if;
  begin update public.offerings set status = 'published' where id = off_id; ok := false;
  exception when others then ok := sqlerrm like '%approved vendors%'; end;
  if not ok then raise exception 'FAIL unapproved publish'; end if;
  checks := checks + 2;

  -- invalid config rejected by CHECK
  begin insert into public.offerings(org_id, category_id, slug, title, config, created_by)
    values (org_a, cat, 'bad', 'bad one', '{"pricing":{"mode":"nope"}}', ua); ok := false;
  exception when others then ok := true; end;
  if not ok then raise exception 'FAIL invalid config accepted'; end if;
  checks := checks + 1;

  -- exempt dealer applies, staff approves
  select id into app_id from public.submit_vendor_application(org_a, jsonb_build_object(
    'legal_entity','exempt_dealer','legal_name','Print A','tax_id','123456782','owner_name','A','contact_email','a@a.co',
    'contact_phone','0501234567','business_types', jsonb_build_array('print_house'),'category_ids', jsonb_build_array(cat),
    'about','Best cards','service_areas', jsonb_build_array('North'),'accept_terms', true));
  perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
  perform public.review_vendor_application(app_id, 'approved', null);
  execute 'reset role';
  if not (select vat_exempt from public.organizations where id = org_a) then raise exception 'FAIL vat_exempt'; end if;
  if (select about from public.vendor_pages where org_id = org_a) <> 'Best cards' then raise exception 'FAIL vendor page'; end if;
  checks := checks + 2;
  execute 'set local role authenticated';

  -- approved vendor publishes
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  update public.offerings set status = 'published' where id = off_id;
  if (select published_at from public.offerings where id = off_id) is null then raise exception 'FAIL published_at'; end if;
  checks := checks + 1;

  -- other tenant: sees it publicly but cannot edit or delete it
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  select (public.create_organization('Agency B', 'agency-b2', '{ad_agency}')).id into org_b;
  select count(*) into n from public.offerings where id = off_id;
  if n <> 1 then raise exception 'FAIL public read'; end if;
  update public.offerings set title = 'hacked' where id = off_id;
  if (select title from public.offerings where id = off_id) = 'hacked' then raise exception 'FAIL cross-tenant update'; end if;
  begin insert into public.offerings(org_id, category_id, slug, title, config, created_by) values (org_a, cat, 'x', 'xx', cfg, ub); ok := false;
  exception when others then ok := true; end;
  if not ok then raise exception 'FAIL cross-tenant insert'; end if;
  checks := checks + 3;

  -- designer in org A cannot manage the catalog
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  select id into role_designer from public.org_roles where org_id = org_a and key = 'designer';
  declare tok text; begin
    select token into tok from public.invite_member(org_a, 'v-b@tunnel.test', role_designer);
    perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
    perform public.accept_invitation(tok);
  end;
  update public.offerings set title = 'designer edit' where id = off_id;
  if (select title from public.offerings where id = off_id) = 'designer edit' then raise exception 'FAIL designer edit'; end if;
  checks := checks + 1;

  -- anon: public API works, drafts invisible, server-side price matches the engine
  execute 'reset role';
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  select count(*) into n from public.public_listings(cat, null, 10);
  if n <> 1 then raise exception 'FAIL public_listings %', n; end if;
  r := public.price_offering(off_id, '{"quantity":250,"options":{"paper":"350g"}}');
  if (r->>'total')::int <> 12500 or not (r->>'vat_exempt')::boolean then raise exception 'FAIL price_offering %', r; end if;
  if public.public_offering('print-a', 'cards') is null then raise exception 'FAIL public_offering'; end if;
  if public.public_vendor('print-a')->'page'->>'about' <> 'Best cards' then raise exception 'FAIL public_vendor'; end if;
  if public.public_vendor('agency-b2') is not null then raise exception 'FAIL unapproved vendor exposed'; end if;
  checks := checks + 5;

  -- suspension hides everything
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  perform public.review_vendor_application(app_id, 'suspended', 'test');
  execute 'reset role';
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  select count(*) into n from public.offerings;
  if n <> 0 then raise exception 'FAIL suspended vendor visible'; end if;
  if (public.price_offering(off_id, '{"quantity":250,"options":{"paper":"350g"}}')->>'ok')::boolean then raise exception 'FAIL suspended price'; end if;
  checks := checks + 2;

  execute 'reset role';
  raise exception 'OFFERINGS TESTS PASSED (% checks)', checks;
end $$;
