-- Closed beta: public sign-up is OFF until the owner approves launch.
-- Enforced in the auth.users insert trigger, so it also blocks direct calls to the Supabase Auth API.
-- Allowed while closed: bootstrap admins, emails on the early-access list, and people with an open workspace invitation.

create table public.early_access (
  email citext primary key,
  note text,
  added_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
alter table public.early_access enable row level security;
create policy early_access_admin on public.early_access for all to authenticated
  using (public.is_platform_staff(array['admin']::public.platform_role[]))
  with check (public.is_platform_staff(array['admin']::public.platform_role[]));

insert into public.feature_flags(key, enabled, description)
values ('auth.signup_open', false, 'Public sign-up. While off, only early-access emails, invited employees and admins can create accounts')
on conflict do nothing;

create or replace function public.signup_allowed(p_email text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.feature_flags where key = 'auth.signup_open' and enabled)
      or exists (select 1 from public.platform_admin_bootstrap where email = lower(p_email))
      or exists (select 1 from public.early_access where email = lower(p_email))
      or exists (select 1 from public.invitations where email = lower(p_email)
                 and accepted_at is null and revoked_at is null and expires_at > now());
$$;
revoke execute on function public.signup_allowed(text) from public, anon, authenticated;
grant execute on function public.signup_allowed(text) to anon, authenticated;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_locale public.app_locale;
begin
  if not public.signup_allowed(new.email) then
    raise exception 'signup closed' using errcode = 'P0001';
  end if;
  v_locale := case when new.raw_user_meta_data->>'locale' in ('he','ar','en')
                   then (new.raw_user_meta_data->>'locale')::public.app_locale else 'he' end;
  insert into public.profiles(id, email, full_name, locale, platform_role)
  values (
    new.id, new.email,
    nullif(new.raw_user_meta_data->>'full_name', ''),
    v_locale,
    case when exists (select 1 from public.platform_admin_bootstrap b where b.email = new.email)
         then 'super_admin'::public.platform_role else 'none' end
  );
  return new;
end; $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
