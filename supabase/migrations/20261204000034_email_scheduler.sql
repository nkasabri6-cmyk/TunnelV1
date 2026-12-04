-- M34: free email scheduling without Vercel Pro.
-- Vercel Hobby only allows cron jobs once a day. Supabase includes pg_cron and pg_net on every plan, so the
-- database itself calls the app's dispatch endpoint every minute. The endpoint URL and its secret are NOT in
-- this file: an admin stores them once in Supabase Vault ('email_dispatch_url', 'email_dispatch_secret').
-- Until both exist the tick does nothing. Sending is still governed by the email center (connected provider,
-- sending switched on, demo never sends to real people).

-- Local and CI Postgres have neither extension: there the function exists and the schedule is skipped.
do $x$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then create extension if not exists pg_net with schema extensions; end if;
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then create extension if not exists pg_cron with schema pg_catalog; end if;
end $x$;

/** One tick: call the dispatch endpoint if it is configured. Returns the pg_net request id, or null. */
create or replace function public.email_dispatch_tick()
returns bigint language plpgsql security definer set search_path = public, extensions as $$
declare v_url text; v_secret text; v_id bigint;
begin
  if to_regclass('vault.decrypted_secrets') is null then return null; end if;
  execute $q$select max(decrypted_secret) filter (where name = 'email_dispatch_url'),
                    max(decrypted_secret) filter (where name = 'email_dispatch_secret')
               from vault.decrypted_secrets where name in ('email_dispatch_url', 'email_dispatch_secret')$q$ into v_url, v_secret;
  if v_url is null or v_secret is null or v_url !~ '^https://[^ ]+/api/email/dispatch$' or char_length(v_secret) < 16 then return null; end if;
  -- nothing queued → no call
  if not exists (select 1 from public.email_outbox where status = 'queued' and next_attempt_at <= now()) then return null; end if;
  if to_regprocedure('net.http_get(text,jsonb,jsonb,integer)') is null then return null; end if;
  select net.http_get(url := v_url, headers := jsonb_build_object('Authorization', 'Bearer ' || v_secret), timeout_milliseconds := 20000) into v_id;
  return v_id;
end; $$;
revoke execute on function public.email_dispatch_tick() from public, anon, authenticated;

-- every minute (only when pg_cron exists); idempotent re-schedule; pg_net's response log kept small
do $x$ begin
  if to_regclass('cron.job') is null then return; end if;
  perform cron.unschedule(jobid) from cron.job where jobname in ('tunnel-email-dispatch', 'tunnel-net-cleanup');
  perform cron.schedule('tunnel-email-dispatch', '* * * * *', 'select public.email_dispatch_tick()');
  perform cron.schedule('tunnel-net-cleanup', '17 3 * * *', $c$delete from net._http_response where created < now() - interval '2 days'$c$);
end $x$;

/** Staff: is automatic sending scheduled and configured, and how did the last call go? (no secrets returned) */
create or replace function public.email_scheduler_status()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cron boolean := false; v_conf boolean := false; v_last jsonb;
begin
  if not public.is_platform_staff() then raise exception 'forbidden'; end if;
  if to_regclass('cron.job') is not null then
    execute $q$select exists (select 1 from cron.job where jobname = 'tunnel-email-dispatch' and active)$q$ into v_cron;
  end if;
  if to_regclass('vault.decrypted_secrets') is not null then
    execute $q$select count(*) = 2 from vault.secrets where name in ('email_dispatch_url', 'email_dispatch_secret')$q$ into v_conf;
  end if;
  if to_regclass('net._http_response') is not null then
    execute $q$select jsonb_build_object('status', status_code, 'at', created) from net._http_response order by created desc limit 1$q$ into v_last;
  end if;
  return jsonb_build_object('scheduled', v_cron, 'configured', v_conf, 'last_call', v_last);
end; $$;
revoke execute on function public.email_scheduler_status() from public, anon;
grant execute on function public.email_scheduler_status() to authenticated;
