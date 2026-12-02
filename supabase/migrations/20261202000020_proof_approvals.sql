-- Proof approval (spec §8 print approvals, scenario "send graphics for approval → customer approves").
-- The business attaches a file with purpose 'proof' to the order; the buyer approves it or asks for changes.
-- Every decision is kept (history) and also written to the order timeline.

create type public.proof_decision as enum ('approved', 'changes');

create table public.proof_decisions (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  file_id uuid not null references public.file_assets(id) on delete cascade,
  decision public.proof_decision not null,
  note text check (note is null or char_length(note) <= 2000),
  decided_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);
create index proof_decisions_order_idx on public.proof_decisions(order_id, created_at desc);
alter table public.proof_decisions enable row level security;
create policy proof_decisions_read on public.proof_decisions for select to authenticated using (public.can_see_order(order_id));

create or replace function public.decide_proof(p_order uuid, p_file uuid, p_decision public.proof_decision, p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare o public.orders; f public.file_assets; v_id uuid;
begin
  select * into o from public.orders where id = p_order;
  if o.id is null or not (public.has_org_permission(o.buyer_org_id, 'orders.purchase') or o.buyer_user_id = auth.uid()) then raise exception 'forbidden'; end if;
  if o.status in ('declined', 'cancelled', 'completed') then raise exception 'order closed'; end if;
  select * into f from public.file_assets where id = p_file and entity_type = 'order' and entity_id = p_order and purpose = 'proof' and deleted_at is null;
  if f.id is null then raise exception 'proof not found'; end if;
  if p_decision = 'changes' and coalesce(trim(p_note), '') = '' then raise exception 'a note is required for this decision'; end if;
  insert into public.proof_decisions(order_id, file_id, decision, note, decided_by)
  values (p_order, p_file, p_decision, nullif(trim(p_note), ''), auth.uid()) returning id into v_id;
  insert into public.order_events(order_id, actor_id, note)
  values (p_order, auth.uid(), 'proof:' || p_decision::text || ':' || f.name || case when nullif(trim(p_note), '') is null then '' else E'\n' || trim(p_note) end);
  return v_id;
end; $$;
revoke execute on function public.decide_proof(uuid, uuid, public.proof_decision, text) from public, anon;
grant execute on function public.decide_proof(uuid, uuid, public.proof_decision, text) to authenticated;
