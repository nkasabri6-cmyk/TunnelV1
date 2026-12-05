-- Two-step verification in the database (M60): every table with row security carries the restrictive mfa_gate policy
-- (so a new table can't be forgotten), and a person with a verified authenticator at session level aal1 reads and writes
-- nothing, while aal2 — and people without an authenticator — work as usual. Always rolls back.
do $$
declare missing text; u uuid := gen_random_uuid(); v uuid := gen_random_uuid(); org uuid; n int; checks int := 0;
begin
  select string_agg(c.relname, ', ') into missing from pg_class c join pg_namespace s on s.oid = c.relnamespace
   where s.nspname = 'public' and c.relkind in ('r', 'p') and c.relrowsecurity
     and not exists (select 1 from pg_policy p where p.polrelid = c.oid and p.polname = 'mfa_gate');
  if missing is not null then raise exception 'FAIL tables without mfa_gate: % (add "select public.mfa_gate_all();" to the migration)', missing; end if;
  checks := checks + 1;

  if to_regclass('auth.mfa_factors') is null then
    create table auth.mfa_factors (id uuid primary key, user_id uuid, status text, factor_type text, created_at timestamptz, updated_at timestamptz);
  end if;
  update public.feature_flags set enabled = true where key = 'auth.signup_open';
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u, 'mfa1@t.test', 'authenticated', 'authenticated', '{"full_name":"Gate One"}', '00000000-0000-0000-0000-000000000000'),
    (v, 'mfa2@t.test', 'authenticated', 'authenticated', '{"full_name":"Gate Two"}', '00000000-0000-0000-0000-000000000000');
  execute 'insert into auth.mfa_factors(id, user_id, status, factor_type, created_at, updated_at) values (gen_random_uuid(), $1, ''verified'', ''totp'', now(), now())' using u;

  execute 'set local role authenticated';
  -- aal1 with an authenticator: nothing visible, nothing writable
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  if public.aal_ok() then raise exception 'FAIL aal_ok true at aal1'; end if;
  select count(*) into n from public.profiles where id = u;
  if n <> 0 then raise exception 'FAIL profile visible at aal1'; end if;
  update public.profiles set full_name = 'Hacked' where id = u;
  get diagnostics n = row_count; if n <> 0 then raise exception 'FAIL write at aal1'; end if;
  begin perform public.api_pre_request(); raise exception 'FAIL pre-request passed'; exception when sqlstate 'PT401' then null; end;
  checks := checks + 4;
  -- aal2: everything as usual
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  if (select full_name from public.profiles where id = u) <> 'Gate One' then raise exception 'FAIL profile at aal2'; end if;
  perform public.api_pre_request();
  select (public.create_organization('Gate Org', 'gate-org', '{print_house}')).id into org;
  if org is null then raise exception 'FAIL create at aal2'; end if;
  checks := checks + 3;
  -- no authenticator: aal1 is enough
  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  if (select full_name from public.profiles where id = v) <> 'Gate Two' then raise exception 'FAIL user without factor'; end if;
  perform public.api_pre_request();
  checks := checks + 2;
  execute 'reset role';
  raise exception 'MFA GATE TESTS PASSED (% checks)', checks;
end $$;
