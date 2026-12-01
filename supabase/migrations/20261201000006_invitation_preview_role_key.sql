-- Return the role key so the UI can show the role in the viewer's language.
drop function if exists public.invitation_preview(text);
create function public.invitation_preview(p_token text)
returns table(org_name text, role_key text, role_name text, email citext, expired boolean)
language sql stable security definer set search_path = public as $$
  select o.name, r.key, r.name, i.email,
         (i.expires_at < now() or i.revoked_at is not null or i.accepted_at is not null)
  from public.invitations i
  join public.organizations o on o.id = i.org_id
  join public.org_roles r on r.id = i.role_id
  where i.token = p_token;
$$;
revoke execute on function public.invitation_preview(text) from public, anon, authenticated;
grant execute on function public.invitation_preview(text) to authenticated;
