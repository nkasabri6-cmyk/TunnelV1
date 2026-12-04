-- M40: AI connections — real business actions beyond reading.
-- New tools (same rules as M36: run as the key's creator, scope read/act, every call logged):
--   read:  search_marketplace, brief_questions, list_clients, list_projects, list_products, sales_report, social_calendar
--   act (direct, reversible, creates drafts or records): create_client, create_project (with optional tasks — e.g. a
--         marketing plan), draft_social_post (always a draft; never published)
--   act (sensitive → waits for a person to approve in TUNNEL): send_quote, request_quote, update_product

create or replace function public.mcp_tool_ext(k public.api_tokens, p_tool text, p_args jsonb, v_lim int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_res jsonb; v_id uuid; t jsonb; n int := 0; a public.agent_actions; v_req public.quote_requests; v_off public.offerings; v_cat uuid;
begin
  case p_tool
  when 'search_marketplace' then
    select coalesce(jsonb_agg(x), '[]') into v_res from (
      select jsonb_build_object('business', l.vendor_name, 'business_slug', l.vendor_slug, 'product', l.title, 'price_from_ils', round(l.price_from / 100.0, 2),
             'category', (select slug from public.categories where id = l.category_id), 'link', '/v/' || l.vendor_slug) x
        from public.public_listings((select id from public.categories where slug = p_args->>'category'), null, 200) l
       where (p_args->>'q' is null or l.title ilike '%' || (p_args->>'q') || '%' or l.vendor_name ilike '%' || (p_args->>'q') || '%')
       limit v_lim) s;

  when 'brief_questions' then
    v_cat := (select id from public.categories where slug = p_args->>'category');
    if v_cat is null then raise exception 'unknown category'; end if;
    v_res := jsonb_build_object('category', p_args->>'category', 'fields', public.brief_for_category(v_cat)->'fields',
             'note', 'Answer every required field in request_quote.brief, using the field keys; multiselect answers are arrays of option values.');

  when 'list_clients' then
    if not public.has_org_permission(k.org_id, 'clients.view') then raise exception 'forbidden'; end if;
    select coalesce(jsonb_agg(x), '[]') into v_res from (
      select jsonb_build_object('id', c.id, 'name', c.name, 'company', c.company, 'email', c.email, 'phone', c.phone, 'stage', c.lead_stage, 'tags', c.tags) x
        from public.contacts c where c.org_id = k.org_id and c.kind = 'client' and not c.archived
         and (p_args->>'q' is null or c.name ilike '%' || (p_args->>'q') || '%' or c.company ilike '%' || (p_args->>'q') || '%')
       order by c.created_at desc limit v_lim) s;

  when 'list_projects' then
    select coalesce(jsonb_agg(x), '[]') into v_res from (
      select jsonb_build_object('id', p.id, 'title', p.title, 'status', p.status, 'due_date', p.due_date, 'budget_ils', round(p.budget / 100.0, 2),
             'client', (select name from public.contacts where id = p.client_id),
             'open_tasks', (select count(*) from public.tasks t where t.project_id = p.id and t.status <> 'done')) x
        from public.projects p where p.org_id = k.org_id and (p_args->>'status' is null or p.status::text = p_args->>'status')
         and (public.has_org_permission(k.org_id, 'projects.view_all') or p.manager_id = k.created_by)
       order by p.created_at desc limit v_lim) s;

  when 'list_products' then
    if not public.has_org_permission(k.org_id, 'catalog.manage') then raise exception 'forbidden'; end if;
    select coalesce(jsonb_agg(x), '[]') into v_res from (
      select jsonb_build_object('id', o.id, 'title', o.title, 'status', o.status, 'price_from_ils', round(o.price_from / 100.0, 2), 'slug', o.slug) x
        from public.offerings o where o.org_id = k.org_id order by o.created_at desc limit v_lim) s;

  when 'sales_report' then
    if not public.has_org_permission(k.org_id, 'finance.view') then raise exception 'forbidden'; end if;
    select jsonb_build_object(
      'months', (select coalesce(jsonb_agg(m order by m->>'month' desc), '[]') from (
         select jsonb_build_object('month', to_char(date_trunc('month', e.entry_date), 'YYYY-MM'),
                'income_ils', round(sum(e.amount) filter (where e.kind = 'income') / 100.0, 2), 'expense_ils', round(sum(e.amount) filter (where e.kind = 'expense') / 100.0, 2)) m
           from public.finance_entries e where e.org_id = k.org_id and e.entry_date >= date_trunc('month', now()) - interval '5 months'
          group by date_trunc('month', e.entry_date)) s),
      'projects', (select coalesce(jsonb_agg(p), '[]') from (
         select jsonb_build_object('project', pr.title, 'income_ils', round(coalesce(sum(e.amount) filter (where e.kind = 'income'), 0) / 100.0, 2),
                'expense_ils', round(coalesce(sum(e.amount) filter (where e.kind = 'expense'), 0) / 100.0, 2)) p
           from public.projects pr left join public.finance_entries e on e.project_id = pr.id
          where pr.org_id = k.org_id group by pr.id, pr.title order by pr.created_at desc limit 10) s),
      'marketplace_orders', (select jsonb_build_object('count', count(*), 'revenue_before_vat_ils', round(coalesce(sum(subtotal), 0) / 100.0, 2))
          from public.orders where vendor_org_id = k.org_id and status not in ('declined', 'cancelled') and created_at >= now() - interval '30 days'),
      'note', 'Amounts before VAT, from TUNNEL records only.')
    into v_res;

  when 'social_calendar' then
    if not (public.has_org_permission(k.org_id, 'social.view') or public.has_org_permission(k.org_id, 'social.publish')) then raise exception 'forbidden'; end if;
    select coalesce(jsonb_agg(x), '[]') into v_res from (
      select jsonb_build_object('id', p.id, 'title', p.title, 'status', p.status, 'networks', p.networks, 'scheduled_at', p.scheduled_at,
             'client', (select name from public.contacts where id = p.client_id)) x
        from public.social_posts p where p.org_id = k.org_id and p.status <> 'archived'
       order by p.scheduled_at nulls last limit v_lim) s;

  when 'create_client' then
    if k.scope <> 'act' then raise exception 'read-only key'; end if;
    if not public.has_org_permission(k.org_id, 'clients.manage') then raise exception 'forbidden'; end if;
    if char_length(trim(coalesce(p_args->>'name', ''))) < 1 then raise exception 'name required'; end if;
    insert into public.contacts(org_id, kind, name, company, email, phone, notes, source, created_by)
    values (k.org_id, 'client', left(trim(p_args->>'name'), 160), nullif(left(p_args->>'company', 160), ''), nullif(p_args->>'email', '')::citext,
            nullif(left(p_args->>'phone', 40), ''), nullif(left(p_args->>'notes', 2000), ''), 'direct', k.created_by)
    returning id into v_id;
    perform public.log_audit(k.org_id, 'ai.client_create', 'contact', v_id::text, jsonb_build_object('key', k.prefix));
    v_res := jsonb_build_object('created', true, 'client_id', v_id);

  when 'create_project' then
    if k.scope <> 'act' then raise exception 'read-only key'; end if;
    if not public.has_org_permission(k.org_id, 'projects.manage') then raise exception 'forbidden'; end if;
    if char_length(trim(coalesce(p_args->>'title', ''))) < 2 then raise exception 'title required'; end if;
    insert into public.projects(org_id, client_id, title, description, due_date, budget, manager_id, created_by)
    values (k.org_id, (select id from public.contacts where id = nullif(p_args->>'client_id', '')::uuid and org_id = k.org_id),
            left(trim(p_args->>'title'), 160), nullif(left(coalesce(p_args->>'description', ''), 8000), ''), nullif(p_args->>'due_date', '')::date,
            case when (p_args->>'budget_ils') ~ '^\d+(\.\d+)?$' then round((p_args->>'budget_ils')::numeric * 100) end, k.created_by, k.created_by)
    returning id into v_id;
    for t in select * from jsonb_array_elements(coalesce(p_args->'tasks', '[]')) limit 30 loop
      if char_length(trim(coalesce(t->>'title', ''))) >= 2 then
        insert into public.tasks(org_id, project_id, title, due_date, created_by)
        values (k.org_id, v_id, left(trim(t->>'title'), 200), nullif(t->>'due_date', '')::date, k.created_by);
        n := n + 1;
      end if;
    end loop;
    perform public.log_audit(k.org_id, 'ai.project_create', 'project', v_id::text, jsonb_build_object('key', k.prefix, 'tasks', n));
    v_res := jsonb_build_object('created', true, 'project_id', v_id, 'tasks', n);

  when 'draft_social_post' then
    if k.scope <> 'act' then raise exception 'read-only key'; end if;
    if not public.has_org_permission(k.org_id, 'social.publish') then raise exception 'forbidden'; end if;
    if char_length(trim(coalesce(p_args->>'title', ''))) < 2 then raise exception 'title required'; end if;
    insert into public.social_posts(org_id, client_id, title, body, networks, format, scheduled_at, created_by)
    values (k.org_id, (select id from public.contacts where id = nullif(p_args->>'client_id', '')::uuid and org_id = k.org_id),
            left(trim(p_args->>'title'), 120), left(coalesce(p_args->>'text', ''), 5000),
            (select coalesce(array_agg(x), '{}') from jsonb_array_elements_text(coalesce(p_args->'networks', '[]')) x
              where x in ('instagram', 'facebook', 'tiktok', 'linkedin', 'x', 'youtube', 'google_business')),
            coalesce(nullif(p_args->>'format', ''), 'post'), nullif(p_args->>'scheduled_at', '')::timestamptz, k.created_by)
    returning id into v_id;
    v_res := jsonb_build_object('created', true, 'post_id', v_id, 'status', 'draft', 'message', 'Saved as a draft. A person reviews, approves and publishes it.');

  when 'send_quote' then
    if k.scope <> 'act' then raise exception 'read-only key'; end if;
    select * into v_req from public.quote_requests where id = nullif(p_args->>'request_id', '')::uuid;
    if v_req.id is null or not (v_req.target_vendor_id = k.org_id or (v_req.target_vendor_id is null and v_req.status = 'open')) then raise exception 'request not found'; end if;
    if not ((p_args->>'price_ils') ~ '^\d+(\.\d+)?$') or (p_args->>'lead_days') !~ '^\d+$' then raise exception 'price and lead_days required'; end if;
    insert into public.agent_actions(org_id, token_id, tool, args, summary)
    values (k.org_id, k.id, p_tool, jsonb_build_object('request_id', v_req.id, 'price', round((p_args->>'price_ils')::numeric * 100)::int, 'lead_days', (p_args->>'lead_days')::int,
              'deliverables', left(coalesce(p_args->>'deliverables', ''), 2000), 'revisions', coalesce((p_args->>'revisions')::int, 2)),
            left('Quote for "' || v_req.title || '": ' || (p_args->>'price_ils') || ' ILS, ' || (p_args->>'lead_days') || ' days', 300))
    returning * into a;
    v_res := jsonb_build_object('approval_required', true, 'action_id', a.id, 'message', 'Waiting for a person to approve this in TUNNEL.');

  when 'request_quote' then
    if k.scope <> 'act' then raise exception 'read-only key'; end if;
    v_cat := (select id from public.categories where slug = p_args->>'category');
    if v_cat is null then raise exception 'unknown category'; end if;
    if char_length(trim(coalesce(p_args->>'title', ''))) < 3 then raise exception 'title required'; end if;
    insert into public.agent_actions(org_id, token_id, tool, args, summary)
    values (k.org_id, k.id, p_tool, jsonb_build_object('category', v_cat, 'title', left(trim(p_args->>'title'), 160), 'brief', coalesce(p_args->'brief', '{}'),
              'budget_max', case when (p_args->>'budget_ils') ~ '^\d+(\.\d+)?$' then round((p_args->>'budget_ils')::numeric * 100)::int end,
              'needed_by', nullif(p_args->>'needed_by', ''),
              'vendor', (select id from public.organizations where slug = p_args->>'business_slug' and public.is_public_vendor(id))),
            left('Quote request: ' || trim(p_args->>'title'), 300))
    returning * into a;
    v_res := jsonb_build_object('approval_required', true, 'action_id', a.id, 'message', 'Waiting for a person to approve this in TUNNEL.');

  when 'update_product' then
    if k.scope <> 'act' then raise exception 'read-only key'; end if;
    select * into v_off from public.offerings where id = nullif(p_args->>'product_id', '')::uuid and org_id = k.org_id;
    if v_off.id is null then raise exception 'product not found'; end if;
    if p_args->>'status' is not null and p_args->>'status' not in ('published', 'draft', 'archived') then raise exception 'bad status'; end if;
    insert into public.agent_actions(org_id, token_id, tool, args, summary)
    values (k.org_id, k.id, p_tool, jsonb_build_object('product_id', v_off.id, 'title', nullif(left(p_args->>'title', 120), ''), 'status', p_args->>'status',
              'description', nullif(left(p_args->>'description', 4000), '')),
            left('Update product "' || v_off.title || '"' || coalesce(' → ' || (p_args->>'status'), ''), 300))
    returning * into a;
    v_res := jsonb_build_object('approval_required', true, 'action_id', a.id, 'message', 'Waiting for a person to approve this in TUNNEL.');

  else raise exception 'unknown tool';
  end case;
  return v_res;
end; $$;
revoke execute on function public.mcp_tool_ext(public.api_tokens, text, jsonb, int) from public, anon, authenticated;

/** Runs an approved action as the approving person (their permissions apply inside each function). */
create or replace function public.agent_execute_ext(a public.agent_actions)
returns void language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  case a.tool
  when 'send_quote' then
    perform public.submit_quote((a.args->>'request_id')::uuid, a.org_id, (a.args->>'price')::int, (a.args->>'lead_days')::int,
                                nullif(a.args->>'deliverables', ''), (a.args->>'revisions')::int, false, null, current_date + 14);
  when 'request_quote' then
    v_id := public.create_quote_request(a.org_id, (a.args->>'category')::uuid, null, nullif(a.args->>'vendor', '')::uuid, a.args->>'title',
                                        coalesce(a.args->'brief', '{}'), null, nullif(a.args->>'budget_max', '')::int, nullif(a.args->>'needed_by', '')::date);
  when 'update_product' then
    if not public.has_org_permission(a.org_id, 'catalog.manage') then raise exception 'forbidden'; end if;
    update public.offerings set title = coalesce(a.args->>'title', title), description = coalesce(a.args->>'description', description),
           status = coalesce((a.args->>'status')::public.offering_status, status)
     where id = (a.args->>'product_id')::uuid and org_id = a.org_id;
  else raise exception 'unknown action';
  end case;
end; $$;
revoke execute on function public.agent_execute_ext(public.agent_actions) from public, anon, authenticated;

create or replace function public.mcp_call(p_token text, p_tool text, p_args jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = public as $$
declare k public.api_tokens; v_res jsonb; v_lim int; v_id uuid; v_o public.orders; v_status text; a public.agent_actions;
begin
  select * into k from public.api_tokens where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex');
  if k.id is null or k.revoked_at is not null or (k.expires_at is not null and k.expires_at < now()) then raise exception 'invalid key'; end if;
  if not exists (select 1 from public.memberships m where m.org_id = k.org_id and m.user_id = k.created_by) then raise exception 'invalid key'; end if;
  -- simple abuse guard: at most 120 calls a minute per key
  if (select count(*) from public.mcp_calls where token_id = k.id and at > now() - interval '1 minute') >= 120 then raise exception 'rate limited'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', k.created_by, 'role', 'authenticated')::text, true);
  update public.api_tokens set last_used_at = now() where id = k.id;
  p_args := coalesce(p_args, '{}');
  v_lim := least(greatest(coalesce((p_args->>'limit')::int, 20), 1), 50);

  begin
    case p_tool
    when 'workspace_summary' then
      select jsonb_build_object(
        'workspace', g.name, 'types', g.business_types,
        'open_orders_as_business', (select count(*) from public.orders where vendor_org_id = k.org_id and status in ('pending_vendor', 'accepted', 'in_production', 'ready', 'shipped')),
        'waiting_for_you', (select count(*) from public.orders where vendor_org_id = k.org_id and status = 'pending_vendor'),
        'open_purchases', (select count(*) from public.orders where buyer_org_id = k.org_id and status not in ('completed', 'declined', 'cancelled')),
        'open_tasks', (select count(*) from public.tasks where org_id = k.org_id and status <> 'done'),
        'overdue_tasks', (select count(*) from public.tasks where org_id = k.org_id and status <> 'done' and due_date < current_date),
        'pending_approvals', (select count(*) from public.agent_actions where org_id = k.org_id and status = 'pending'))
      into v_res from public.organizations g where g.id = k.org_id;

    when 'list_orders' then
      if not public.has_org_permission(k.org_id, 'orders.view') then raise exception 'forbidden'; end if;
      select coalesce(jsonb_agg(x order by x->>'created_at' desc), '[]') into v_res from (
        select jsonb_build_object('number', o.number, 'role', case when o.vendor_org_id = k.org_id then 'selling' else 'buying' end,
               'status', o.status, 'payment', o.payment_status, 'total_ils', round(o.total / 100.0, 2),
               'other_party', (select name from public.organizations where id = case when o.vendor_org_id = k.org_id then o.buyer_org_id else o.vendor_org_id end),
               'created_at', o.created_at, 'items', (select jsonb_agg(i.title) from public.order_items i where i.order_id = o.id)) x
          from public.orders o
         where (o.vendor_org_id = k.org_id or o.buyer_org_id = k.org_id)
           and (p_args->>'status' is null or o.status::text = p_args->>'status')
         order by o.created_at desc limit v_lim) s;

    when 'get_order' then
      if not public.has_org_permission(k.org_id, 'orders.view') then raise exception 'forbidden'; end if;
      select * into v_o from public.orders where number = p_args->>'number' and (vendor_org_id = k.org_id or buyer_org_id = k.org_id);
      if v_o.id is null then raise exception 'order not found'; end if;
      v_res := jsonb_build_object('number', v_o.number, 'status', v_o.status, 'payment', v_o.payment_status, 'fulfillment', v_o.fulfillment,
        'subtotal_ils', round(v_o.subtotal / 100.0, 2), 'vat_ils', round(v_o.vat / 100.0, 2), 'total_ils', round(v_o.total / 100.0, 2),
        'buyer_note', v_o.buyer_note, 'created_at', v_o.created_at,
        'items', (select jsonb_agg(jsonb_build_object('title', i.title, 'price_ils', round(i.price / 100.0, 2), 'selection', i.selection, 'brief', i.brief)) from public.order_items i where i.order_id = v_o.id),
        'history', (select jsonb_agg(jsonb_build_object('to', e.to_status, 'at', e.created_at) order by e.created_at) from public.order_events e where e.order_id = v_o.id and e.to_status is not null));

    when 'list_tasks' then
      select coalesce(jsonb_agg(x), '[]') into v_res from (
        select jsonb_build_object('title', t.title, 'status', t.status, 'priority', t.priority, 'due_date', t.due_date,
               'project', (select title from public.projects where id = t.project_id), 'assignee', (select full_name from public.profiles where id = t.assignee_id)) x
          from public.tasks t
         where t.org_id = k.org_id and (p_args->>'status' is null or t.status::text = p_args->>'status')
           and (t.assignee_id = k.created_by or public.has_org_permission(k.org_id, 'projects.view_all'))
         order by t.due_date nulls last, t.created_at desc limit v_lim) s;

    when 'list_quote_requests' then
      if not public.has_org_permission(k.org_id, 'orders.view') then raise exception 'forbidden'; end if;
      select coalesce(jsonb_agg(x), '[]') into v_res from (
        select jsonb_build_object('id', r.id, 'title', r.title, 'status', r.status, 'needed_by', r.needed_by,
               'budget_max_ils', round(r.budget_max / 100.0, 2), 'brief', r.brief, 'created_at', r.created_at,
               'direction', case when r.buyer_org_id = k.org_id then 'sent' else 'received' end) x
          from public.quote_requests r
         where r.buyer_org_id = k.org_id or r.target_vendor_id = k.org_id
         order by r.created_at desc limit v_lim) s;

    when 'create_task' then
      if k.scope <> 'act' then raise exception 'read-only key'; end if;
      if not public.has_org_permission(k.org_id, 'projects.manage') then raise exception 'forbidden'; end if;
      if char_length(trim(coalesce(p_args->>'title', ''))) < 2 then raise exception 'title required'; end if;
      insert into public.tasks(org_id, title, description, priority, due_date, created_by)
      values (k.org_id, left(trim(p_args->>'title'), 200), nullif(left(coalesce(p_args->>'description', ''), 8000), ''),
              coalesce(nullif(p_args->>'priority', ''), 'normal')::public.task_priority,
              nullif(p_args->>'due_date', '')::date, k.created_by)
      returning id into v_id;
      perform public.log_audit(k.org_id, 'ai.task_create', 'task', v_id::text, jsonb_build_object('key', k.prefix));
      v_res := jsonb_build_object('created', true, 'task_id', v_id);

    when 'request_order_status' then
      -- sensitive: never executed by the AI; waits for a person with orders.manage to approve in TUNNEL
      if k.scope <> 'act' then raise exception 'read-only key'; end if;
      v_status := p_args->>'status';
      if v_status not in ('accepted', 'in_production', 'ready', 'shipped', 'delivered', 'completed', 'declined') then raise exception 'bad status'; end if;
      select * into v_o from public.orders where number = p_args->>'number' and vendor_org_id = k.org_id;
      if v_o.id is null then raise exception 'order not found'; end if;
      insert into public.agent_actions(org_id, token_id, tool, args, summary)
      values (k.org_id, k.id, p_tool, jsonb_build_object('order_id', v_o.id, 'number', v_o.number, 'status', v_status, 'note', left(coalesce(p_args->>'note', ''), 300)),
              left(v_o.number || ' → ' || v_status || coalesce(' · ' || nullif(p_args->>'note', ''), ''), 300))
      returning * into a;
      v_res := jsonb_build_object('approval_required', true, 'action_id', a.id, 'message', 'Waiting for a person to approve this in TUNNEL.');

    else v_res := public.mcp_tool_ext(k, p_tool, p_args, v_lim);
    end case;
  exception when others then
    -- the tool's own writes are rolled back; the failure is logged and returned to the AI as a tool error
    insert into public.mcp_calls(org_id, token_id, tool, ok, error) values (k.org_id, k.id, left(coalesce(p_tool, '?'), 60), false, left(sqlerrm, 200));
    return jsonb_build_object('error', left(sqlerrm, 200));
  end;
  insert into public.mcp_calls(org_id, token_id, tool, ok) values (k.org_id, k.id, left(p_tool, 60), true);
  return v_res;
end; $$;

create or replace function public.decide_agent_action(p_action uuid, p_approve boolean)
returns public.agent_actions language plpgsql security definer set search_path = public as $$
declare a public.agent_actions;
begin
  select * into a from public.agent_actions where id = p_action for update;
  if a.id is null or not public.has_org_permission(a.org_id, 'orders.manage') then raise exception 'forbidden'; end if;
  if a.status <> 'pending' then raise exception 'already decided'; end if;
  if not p_approve then
    update public.agent_actions set status = 'rejected', decided_by = auth.uid(), decided_at = now() where id = p_action returning * into a;
    return a;
  end if;
  begin
    if a.tool = 'request_order_status' then
      perform public.transition_order((a.args->>'order_id')::uuid, (a.args->>'status')::public.order_status, nullif(a.args->>'note', ''));
    else perform public.agent_execute_ext(a);
    end if;
    update public.agent_actions set status = 'executed', decided_by = auth.uid(), decided_at = now(), result = jsonb_build_object('ok', true) where id = p_action returning * into a;
  exception when others then
    update public.agent_actions set status = 'failed', error = left(sqlerrm, 300), decided_by = auth.uid(), decided_at = now() where id = p_action returning * into a;
  end;
  perform public.log_audit(a.org_id, 'ai.action_' || a.status, 'agent_action', a.id::text, jsonb_build_object('tool', a.tool));
  return a;
end; $$;
