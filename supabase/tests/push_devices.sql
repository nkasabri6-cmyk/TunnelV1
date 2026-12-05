-- App push devices (M65): a person registers a token for themselves only; a token moves to whoever registers it
-- last (a shared phone); nobody reads another person's devices. Always rolls back.
do $$
declare a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); n int; checks int := 0;
begin
  update public.feature_flags set enabled = true where key = 'auth.signup_open';
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (a, 'pd-a@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (b, 'pd-b@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.register_push_device('android', 'tok-aaaaaaaaaaaaaaaaaaaaaaaa', '1.0.0');
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.push_devices; if n <> 0 then raise exception 'FAIL b sees a device'; end if;
  begin insert into public.push_devices(user_id, platform, token) values (a, 'ios', 'tok-bbbbbbbbbbbbbbbbbbbbbbbb'); raise exception 'FAIL insert for someone else'; exception when insufficient_privilege then null; end;
  perform public.register_push_device('ios', 'tok-aaaaaaaaaaaaaaaaaaaaaaaa', '1.0.1');
  select count(*) into n from public.push_devices; if n <> 1 then raise exception 'FAIL token moved to b'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select count(*) into n from public.push_devices; if n <> 0 then raise exception 'FAIL a still has it'; end if;
  checks := 4;
  execute 'set local role anon';
  begin perform public.register_push_device('ios', 'tok-cccccccccccccccccccccccc', null); raise exception 'FAIL anon'; exception when insufficient_privilege then null; end;
  execute 'reset role';
  raise exception 'PUSH DEVICES TESTS PASSED (% checks)', checks + 1;
end $$;
