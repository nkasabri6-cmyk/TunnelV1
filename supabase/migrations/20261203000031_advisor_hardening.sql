-- M31: tidy-ups from the Supabase security advisor after applying M19–M30 to Production.
alter function public.email_fill(text, jsonb) set search_path = public;
revoke execute on function public.can_manage_order_money(uuid) from public, anon;
revoke execute on function public.is_finance_staff() from public, anon;
revoke execute on function public.booking_blocks_guard() from public, anon;
revoke execute on function public.promotions_guard() from public, anon;
grant execute on function public.can_manage_order_money(uuid) to authenticated;
grant execute on function public.is_finance_staff() to authenticated;
