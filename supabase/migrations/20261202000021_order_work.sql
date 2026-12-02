-- Marketplace order → work in the Business OS (Addendum 4 §15): one call opens a production project for an accepted order,
-- links the buyer as a client (or creates the client, source 'marketplace'), and creates the work steps as tasks.
-- The customer sees progress (steps done / total) without seeing the business's internal tasks.

create or replace function public.start_order_work(p_order uuid, p_steps text[], p_manager uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare o public.orders; v_client uuid; v_project uuid; v_buyer text; s text; i int := 0;
begin
  select * into o from public.orders where id = p_order;
  if o.id is null or not public.has_org_permission(o.vendor_org_id, 'projects.manage') then raise exception 'forbidden'; end if;
  if o.status in ('pending_vendor', 'declined', 'cancelled') then raise exception 'accept the order first'; end if;
  select id into v_project from public.projects where order_id = p_order and org_id = o.vendor_org_id order by created_at limit 1;
  if v_project is not null then return v_project; end if;
  if coalesce(array_length(p_steps, 1), 0) = 0 or array_length(p_steps, 1) > 30 then raise exception 'between 1 and 30 steps'; end if;
  if p_manager is not null and not exists (select 1 from public.memberships m where m.org_id = o.vendor_org_id and m.user_id = p_manager) then
    raise exception 'manager is not a member';
  end if;

  select name into v_buyer from public.organizations where id = o.buyer_org_id;
  select id into v_client from public.contacts where org_id = o.vendor_org_id and linked_org_id = o.buyer_org_id and not archived order by created_at limit 1;
  if v_client is null then
    insert into public.contacts(org_id, kind, name, source, linked_org_id, created_by)
    values (o.vendor_org_id, 'client', left(coalesce(v_buyer, o.number), 160), 'marketplace', o.buyer_org_id, auth.uid()) returning id into v_client;
  end if;

  insert into public.projects(org_id, client_id, order_id, title, status, start_date, due_date, manager_id, created_by)
  values (o.vendor_org_id, v_client, p_order,
          left(o.number || ' · ' || coalesce((select string_agg(title, ', ') from public.order_items where order_id = p_order), ''), 160),
          'active', current_date, current_date + greatest(o.lead_days, 1), coalesce(p_manager, auth.uid()), auth.uid())
  returning id into v_project;

  foreach s in array p_steps loop
    s := trim(s);
    if char_length(s) between 1 and 200 then
      i := i + 1;
      insert into public.tasks(org_id, project_id, title, sort, created_by) values (o.vendor_org_id, v_project, s, i, auth.uid());
    end if;
  end loop;
  if i = 0 then raise exception 'between 1 and 30 steps'; end if;
  insert into public.order_events(order_id, actor_id, note) values (p_order, auth.uid(), 'work:started');
  return v_project;
end; $$;

create or replace function public.order_progress(p_order uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when public.can_see_order(p_order) then (
    select jsonb_build_object('total', count(t.id), 'done', count(t.id) filter (where t.status = 'done'))
    from public.orders o join public.projects p on p.order_id = o.id and p.org_id = o.vendor_org_id
    join public.tasks t on t.project_id = p.id where o.id = p_order) end;
$$;

revoke execute on function public.start_order_work(uuid, text[], uuid) from public, anon;
revoke execute on function public.order_progress(uuid) from public, anon;
grant execute on function public.start_order_work(uuid, text[], uuid) to authenticated;
grant execute on function public.order_progress(uuid) to authenticated;
