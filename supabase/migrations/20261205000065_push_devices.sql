-- M65 — App devices for push notifications (3.4, X29.5). The app registers its push token here; sending needs
-- Firebase (Android) and an APNs key (iOS), which are not connected yet — nothing is sent from this migration.
create table if not exists public.push_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  platform text not null check (platform in ('ios', 'android')),
  token text not null check (char_length(token) between 20 and 4096),
  app_version text check (char_length(app_version) <= 40),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (token)
);
alter table public.push_devices enable row level security;
drop policy if exists push_devices_own on public.push_devices;
create policy push_devices_own on public.push_devices for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

/** Register (or move) a device token to the signed-in person; a token belongs to one person at a time. */
create or replace function public.register_push_device(p_platform text, p_token text, p_version text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'forbidden'; end if;
  insert into public.push_devices(user_id, platform, token, app_version) values (auth.uid(), p_platform, p_token, p_version)
  on conflict (token) do update set user_id = auth.uid(), platform = excluded.platform, app_version = excluded.app_version, last_seen_at = now();
end $$;
revoke execute on function public.register_push_device(text, text, text) from public, anon;
grant execute on function public.register_push_device(text, text, text) to authenticated;

select public.mfa_gate_all();
notify pgrst, 'reload schema';
