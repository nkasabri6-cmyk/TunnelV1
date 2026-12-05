-- M60 — Two-step verification enforced by the database and the API, not only by the screens (29.3).
-- A person who turned on an authenticator app and signed in with the password only (session level aal1)
-- can't read or change anything until the code is entered:
--   1. every API request (tables, views, functions) is refused before it runs (PostgREST pre-request hook);
--   2. every table, and the file storage, has a restrictive row policy, so realtime and any other path see nothing;
-- People without an authenticator, anonymous visitors and the server's own key are not affected.

create or replace function public.aal_ok() returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then return true; end if;
  if coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'aal', 'aal1') = 'aal2' then return true; end if;
  if to_regclass('auth.mfa_factors') is null then return true; end if;
  return not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified');
end $$;
revoke execute on function public.aal_ok() from public;
grant execute on function public.aal_ok() to anon, authenticated, service_role;

-- 1. API: refuse the whole request (HTTP 401 with a clear code) — this also covers functions that run with owner rights
create or replace function public.api_pre_request() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.aal_ok() then
    raise exception using errcode = 'PT401', message = 'mfa_required',
      detail = 'Two-step verification is on for this account: enter the code from the authenticator app first.';
  end if;
end $$;
revoke execute on function public.api_pre_request() from public;
grant execute on function public.api_pre_request() to anon, authenticated, service_role;

do $x$ begin
  execute 'alter role authenticator set pgrst.db_pre_request = ''public.api_pre_request''';
exception when insufficient_privilege or undefined_object then
  raise notice 'authenticator role not configurable here (test database)';
end $x$;

-- 2. Rows: a restrictive policy on every table with row security, and on stored files
create or replace function public.mfa_gate_all() returns int language plpgsql as $$
declare t record; n int := 0;
begin
  for t in
    select c.relname from pg_class c join pg_namespace s on s.oid = c.relnamespace
     where s.nspname = 'public' and c.relkind in ('r', 'p') and c.relrowsecurity
       and not exists (select 1 from pg_policy p where p.polrelid = c.oid and p.polname = 'mfa_gate')
  loop
    execute format('create policy mfa_gate on public.%I as restrictive for all to authenticated using ((select public.aal_ok())) with check ((select public.aal_ok()))', t.relname);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.mfa_gate_all() from public, anon, authenticated;
select public.mfa_gate_all();

do $x$ begin
  if to_regclass('storage.objects') is not null and not exists (select 1 from pg_policy where polrelid = to_regclass('storage.objects') and polname = 'mfa_gate') then
    execute 'create policy mfa_gate on storage.objects as restrictive for all to authenticated using ((select public.aal_ok())) with check ((select public.aal_ok()))';
  end if;
end $x$;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';
