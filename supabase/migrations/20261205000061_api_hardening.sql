-- M61 — API hardening after the security review.
-- Internal helpers that take an order or user id are no longer callable from the API (they are used only inside
-- other database functions); the one order helper the screens use answers only the order's parties and staff;
-- business reports are not callable without signing in; sign-up eligibility can't be probed from outside.

-- order helpers: internal only
revoke execute on function public.order_paid_amount(uuid) from public, anon, authenticated;
revoke execute on function public.order_proof_state(uuid) from public, anon, authenticated;
revoke execute on function public.order_included_revisions(uuid) from public, anon, authenticated;
revoke execute on function public.notify_allowed(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.resolve_commission_bps(uuid, uuid, timestamptz) from public, anon, authenticated;
revoke execute on function public.signup_allowed(text) from public, anon, authenticated;

-- the amount still due: only for the customer, the business, or TUNNEL staff
create or replace function public.order_amount_due(p_order uuid)
returns integer language sql stable security definer set search_path = public as $$
  select case when o.status in ('accepted', 'in_production', 'ready', 'shipped', 'delivered', 'completed')
              then greatest(o.total - (select coalesce(sum(amount), 0) from public.payments p where p.order_id = o.id and p.status = 'succeeded'), 0)
              else 0 end::int
    from public.orders o
   where o.id = p_order
     and (auth.uid() is null or public.is_order_party(p_order) or public.is_platform_staff(array['super_admin', 'admin', 'support', 'finance']::public.platform_role[]));
$$;

-- business reports need a signed-in member (they already check permissions inside)
revoke execute on function public.lead_conversions(uuid, date, date) from public, anon;
revoke execute on function public.marketing_cost_summary(uuid, date, date) from public, anon;
grant execute on function public.lead_conversions(uuid, date, date) to authenticated;
grant execute on function public.marketing_cost_summary(uuid, date, date) to authenticated;

-- fixed search path for the remaining functions flagged by the advisor
alter function public.landing_sections_valid(jsonb) set search_path = public;
do $x$ declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'demo' and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')
  loop execute format('alter function %s set search_path = public, demo', f.sig); end loop;
end $x$;

select public.mfa_gate_all();
notify pgrst, 'reload schema';
