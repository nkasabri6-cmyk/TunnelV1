-- M56: final approval before production (8.40).
--   When a business has sent a proof on an order, the order can't move into production until the customer approved
--   the latest proof. (Orders with no proof — e.g. the customer's own print-ready file — keep the business's judgement.)
--   The business sees why the button is blocked; the customer approves the proof in the order as before.

create or replace function public.order_proof_state(p_order uuid)
returns text language sql stable security definer set search_path = public as $$
  -- 'none' | 'approved' | 'waiting' | 'changes'
  with last_proof as (
    select f.id from public.file_assets f where f.entity_type = 'order' and f.entity_id = p_order and f.purpose = 'proof' and f.deleted_at is null
    order by f.created_at desc limit 1)
  select case when not exists (select 1 from last_proof) then 'none'
    else coalesce((select d.decision::text from public.proof_decisions d where d.file_id = (select id from last_proof) order by d.created_at desc limit 1), 'waiting') end;
$$;

create or replace function public.orders_production_gate()
returns trigger language plpgsql security definer set search_path = public as $$
declare st text;
begin
  if new.status = 'in_production' and old.status is distinct from 'in_production' then
    st := public.order_proof_state(new.id);
    if st in ('waiting', 'changes') then raise exception 'proof not approved'; end if;
  end if;
  return new;
end; $$;
drop trigger if exists orders_production_gate on public.orders;
create trigger orders_production_gate before update of status on public.orders for each row execute function public.orders_production_gate();

revoke execute on function public.orders_production_gate() from public, anon, authenticated;
revoke execute on function public.order_proof_state(uuid) from public, anon;
grant execute on function public.order_proof_state(uuid) to authenticated;
