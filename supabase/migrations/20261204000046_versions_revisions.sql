-- M46: versions and revision rounds. Every proof/draft the business sends on an order is a numbered version that stays in
-- the order (and its work project); each customer decision is kept. Included revision rounds come from the accepted quote,
-- the product's settings or the category's defaults; rounds beyond them are shown as extra (priced by the business).

-- products can state how many revision rounds they include (null = not stated)
alter table public.offerings add column if not exists revisions int check (revisions is null or revisions between 0 and 20);

/** Included revision rounds for an order: the quote's, else the products', else the category default. */
create or replace function public.order_included_revisions(p_order uuid)
returns int language sql stable security definer set search_path = public as $$
  select coalesce(
    (select q.revisions from public.orders o join public.quotes q on q.id = o.quote_id where o.id = p_order),
    (select max(f.revisions) from public.order_items i join public.offerings f on f.id = i.offering_id where i.order_id = p_order),
    (select max((b.deliverables->>'revisions')::int) from public.order_items i join public.brief_templates b on b.category_id = i.category_id
      where i.order_id = p_order and b.deliverables ? 'revisions'));
$$;

/** All versions (proofs) of an order with the customer's decisions, and the revision rounds used vs included. */
create or replace function public.order_versions(p_order uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when public.can_see_order(p_order) then jsonb_build_object(
    'included', public.order_included_revisions(p_order),
    'used', (select count(*) from public.proof_decisions d where d.order_id = p_order and d.decision = 'changes'),
    'approved', exists (select 1 from public.proof_decisions d where d.order_id = p_order and d.decision = 'approved'),
    'versions', coalesce((
      select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'note', f.note, 'at', f.created_at, 'n', f.n,
               'decision', d.decision, 'decision_note', d.note, 'decided_at', d.created_at) order by f.n desc)
      from (select fa.*, row_number() over (order by fa.created_at) n from public.file_assets fa
            where fa.entity_type = 'order' and fa.entity_id = p_order and fa.purpose = 'proof' and fa.deleted_at is null) f
      left join lateral (select decision, note, created_at from public.proof_decisions x where x.file_id = f.id order by created_at desc limit 1) d on true), '[]'),
    'finals', coalesce((select jsonb_agg(jsonb_build_object('id', fa.id, 'name', fa.name, 'at', fa.created_at) order by fa.created_at desc)
      from public.file_assets fa where fa.entity_type = 'order' and fa.entity_id = p_order and fa.purpose = 'deliverable' and fa.deleted_at is null), '[]')
  ) end;
$$;

-- a decision on an older version than the latest isn't allowed (the customer reviews the current one)
create or replace function public.decide_proof(p_order uuid, p_file uuid, p_decision public.proof_decision, p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare o public.orders; f public.file_assets; v_id uuid; v_latest uuid;
begin
  select * into o from public.orders where id = p_order;
  if o.id is null or not (public.has_org_permission(o.buyer_org_id, 'orders.purchase') or o.buyer_user_id = auth.uid()) then raise exception 'forbidden'; end if;
  if o.status in ('declined', 'cancelled', 'completed') then raise exception 'order closed'; end if;
  select * into f from public.file_assets where id = p_file and entity_type = 'order' and entity_id = p_order and purpose = 'proof' and deleted_at is null;
  if f.id is null then raise exception 'proof not found'; end if;
  select id into v_latest from public.file_assets where entity_type = 'order' and entity_id = p_order and purpose = 'proof' and deleted_at is null order by created_at desc limit 1;
  if v_latest <> p_file then raise exception 'not the latest version'; end if;
  if p_decision = 'changes' and coalesce(trim(p_note), '') = '' then raise exception 'a note is required for this decision'; end if;
  insert into public.proof_decisions(order_id, file_id, decision, note, decided_by)
  values (p_order, p_file, p_decision, nullif(trim(p_note), ''), auth.uid()) returning id into v_id;
  insert into public.order_events(order_id, actor_id, note)
  values (p_order, auth.uid(), 'proof:' || p_decision::text || ':' || f.name || case when nullif(trim(p_note), '') is null then '' else E'\n' || trim(p_note) end);
  return v_id;
end; $$;

revoke execute on function public.order_included_revisions(uuid) from public, anon;
revoke execute on function public.order_versions(uuid) from public, anon;
grant execute on function public.order_included_revisions(uuid) to authenticated;
grant execute on function public.order_versions(uuid) to authenticated;
