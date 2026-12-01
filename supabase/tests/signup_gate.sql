-- Closed beta: sign-up blocked unless allowlisted / invited / bootstrap admin. Always rolls back.
do $$
declare ok boolean; checks int := 0; owner uuid := gen_random_uuid(); org uuid; role_id uuid;
begin
  begin
    insert into auth.users(id, email, aud, role, instance_id) values (gen_random_uuid(), 'stranger@t.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000');
    ok := false;
  exception when others then ok := sqlerrm like '%signup closed%'; end;
  if not ok then raise exception 'FAIL stranger signed up'; end if;
  checks := checks + 1;

  insert into public.early_access(email) values ('beta@t.test');
  insert into auth.users(id, email, aud, role, instance_id) values (owner, 'BETA@t.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000');
  if not exists (select 1 from public.profiles where id = owner) then raise exception 'FAIL allowlisted user'; end if;
  checks := checks + 1;

  -- an invited employee can sign up while closed
  perform set_config('request.jwt.claims', json_build_object('sub', owner, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  org := (public.create_organization('Beta Co', 'beta-co', '{print_house}')).id;
  select id into role_id from public.org_roles where org_id = org and key = 'production';
  perform public.invite_member(org, 'worker@t.test', role_id);
  -- invited users can't see the allowlist
  begin perform count(*) from public.early_access; ok := (select count(*) from public.early_access) = 0; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL allowlist readable'; end if;
  execute 'reset role';
  insert into auth.users(id, email, aud, role, instance_id) values (gen_random_uuid(), 'worker@t.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000');
  checks := checks + 2;

  -- the bootstrap admin can always sign up
  insert into auth.users(id, email, aud, role, instance_id) values (gen_random_uuid(), 'nkasabri6@gmail.com', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000');
  if (select platform_role from public.profiles where email = 'nkasabri6@gmail.com') <> 'super_admin' then raise exception 'FAIL bootstrap admin'; end if;
  checks := checks + 1;

  raise exception 'SIGNUP TESTS PASSED (% checks)', checks;
end $$;
