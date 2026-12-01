-- Least-privilege EXECUTE grants for TUNNEL functions. Postgres grants EXECUTE to PUBLIC by default.
-- (Listed explicitly: a blanket revoke would also hit citext/pgcrypto functions in this schema.)

do $$
declare f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (
      'is_platform_staff','is_org_member','has_org_permission','log_audit','touch_updated_at',
      'handle_new_user','guard_profile_update','guard_org_update','create_organization','invite_member',
      'accept_invitation','invitation_preview','change_member_role','remove_member','is_valid_il_id',
      'submit_vendor_application','review_vendor_application','resolve_commission_bps')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;

-- RLS helpers (used inside policies, so the querying role needs EXECUTE)
grant execute on function public.is_platform_staff(public.platform_role[]) to anon, authenticated;
grant execute on function public.is_org_member(uuid) to authenticated;
grant execute on function public.has_org_permission(uuid, text) to authenticated;
grant execute on function public.is_valid_il_id(text) to authenticated;

-- Signed-in user RPCs (each checks auth.uid() and permissions internally)
grant execute on function public.create_organization(text, text, public.business_type[]) to authenticated;
grant execute on function public.invite_member(uuid, text, uuid) to authenticated;
grant execute on function public.accept_invitation(text) to authenticated;
grant execute on function public.invitation_preview(text) to authenticated;
grant execute on function public.change_member_role(uuid, uuid, uuid) to authenticated;
grant execute on function public.remove_member(uuid, uuid) to authenticated;
grant execute on function public.submit_vendor_application(uuid, jsonb) to authenticated;
grant execute on function public.review_vendor_application(uuid, public.vendor_status, text) to authenticated;
grant execute on function public.resolve_commission_bps(uuid, uuid, timestamptz) to authenticated;
