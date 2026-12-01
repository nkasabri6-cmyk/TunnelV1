-- Allow trusted server-side SQL (no auth.uid(): migrations, service role) to assign platform roles.
-- Signed-in users still need super_admin. (Also folded into 000001 for fresh installs; idempotent.)
create or replace function public.guard_profile_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.platform_role is distinct from old.platform_role
     and auth.uid() is not null
     and not public.is_platform_staff(array['super_admin']::public.platform_role[]) then
    raise exception 'not allowed to change platform_role';
  end if;
  if new.email is distinct from old.email and auth.uid() is not null then
    new.email := old.email;
  end if;
  return new;
end; $$;
revoke execute on function public.guard_profile_update() from public, anon, authenticated;
