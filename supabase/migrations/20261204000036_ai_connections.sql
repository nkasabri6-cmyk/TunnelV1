-- M36: connect Claude / ChatGPT (or any MCP client) to a workspace — real actions within permissions.
-- A workspace creates an access key (shown once, stored only as a SHA-256 hash). Every call runs as the person who
-- created the key, so their current permissions apply, and the key's scope narrows it further:
--   read → read-only tools;  act → may also create tasks, and may REQUEST sensitive actions (order status changes,
--   sending quotes) which wait for a human to approve in TUNNEL. No paid AI runs on TUNNEL's side: the customer's own
--   Claude/ChatGPT does the thinking.

create table public.api_tokens (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 60),
  client text not null default 'other' check (client in ('claude', 'chatgpt', 'other')),
  scope text not null default 'read' check (scope in ('read', 'act')),
  token_hash text not null unique,
  prefix text not null,
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  last_used_at timestamptz,
  revoked_at timestamptz
);
create index api_tokens_org on public.api_tokens(org_id, created_at desc);
alter table public.api_tokens enable row level security;
create policy api_tokens_read on public.api_tokens for select to authenticated using (public.has_org_permission(org_id, 'integrations.manage'));

create table public.agent_actions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  token_id uuid references public.api_tokens(id) on delete set null,
  tool text not null,
  args jsonb not null default '{}',
  summary text not null check (char_length(summary) <= 300),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'executed', 'failed')),
  result jsonb,
  error text,
  created_at timestamptz not null default now(),
  decided_by uuid references public.profiles(id),
  decided_at timestamptz
);
create index agent_actions_org on public.agent_actions(org_id, status, created_at desc);
alter table public.agent_actions enable row level security;
create policy agent_actions_read on public.agent_actions for select to authenticated
  using (public.has_org_permission(org_id, 'integrations.manage') or public.has_org_permission(org_id, 'orders.manage'));

-- every call, for the workspace's own audit (tool name and outcome; no arguments with personal data)
create table public.mcp_calls (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.organizations(id) on delete cascade,
  token_id uuid references public.api_tokens(id) on delete set null,
  tool text not null,
  ok boolean not null,
  error text,
  at timestamptz not null default now()
);
create index mcp_calls_org on public.mcp_calls(org_id, at desc);
alter table public.mcp_calls enable row level security;
create policy mcp_calls_read on public.mcp_calls for select to authenticated using (public.has_org_permission(org_id, 'integrations.manage'));

/** Create a key. Returns the secret ONCE; only its hash is kept. */
create or replace function public.create_api_token(p_org uuid, p_name text, p_client text, p_scope text, p_days int default 90)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_secret text; v_id uuid;
begin
  if not public.has_org_permission(p_org, 'integrations.manage') then raise exception 'forbidden'; end if;
  if (select count(*) from public.api_tokens where org_id = p_org and revoked_at is null) >= 10 then raise exception 'too many keys'; end if;
  v_secret := 'tnl_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into public.api_tokens(org_id, name, client, scope, token_hash, prefix, created_by, expires_at)
  values (p_org, trim(p_name), p_client, p_scope, encode(sha256(convert_to(v_secret, 'UTF8')), 'hex'), left(v_secret, 12), auth.uid(),
          case when p_days is null or p_days <= 0 then null else now() + make_interval(days => least(p_days, 365)) end)
  returning id into v_id;
  perform public.log_audit(p_org, 'api_token.create', 'api_token', v_id::text, jsonb_build_object('client', p_client, 'scope', p_scope));
  return jsonb_build_object('id', v_id, 'secret', v_secret);
end; $$;

create or replace function public.revoke_api_token(p_token uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_org uuid;
begin
  select org_id into v_org from public.api_tokens where id = p_token;
  if v_org is null or not public.has_org_permission(v_org, 'integrations.manage') then raise exception 'forbidden'; end if;
  update public.api_tokens set revoked_at = now() where id = p_token and revoked_at is null;
  update public.agent_actions set status = 'rejected', error = 'key revoked', decided_by = auth.uid(), decided_at = now() where token_id = p_token and status = 'pending';
  perform public.log_audit(v_org, 'api_token.revoke', 'api_token', p_token::text, '{}');
end; $$;

/**
 * The single entry point for MCP tools. Called by the app's /api/mcp route with the caller's key (no session).
 * Runs as the key's creator for this transaction only, so every existing permission check applies.
 */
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

    else raise exception 'unknown tool';
    end case;
  exception when others then
    -- the tool's own writes are rolled back; the failure is logged and returned to the AI as a tool error
    insert into public.mcp_calls(org_id, token_id, tool, ok, error) values (k.org_id, k.id, left(coalesce(p_tool, '?'), 60), false, left(sqlerrm, 200));
    return jsonb_build_object('error', left(sqlerrm, 200));
  end;
  insert into public.mcp_calls(org_id, token_id, tool, ok) values (k.org_id, k.id, left(p_tool, 60), true);
  return v_res;
end; $$;

/** A person approves or rejects an AI-requested action; approval executes it as that person (their permissions). */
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
    else raise exception 'unknown action';
    end if;
    update public.agent_actions set status = 'executed', decided_by = auth.uid(), decided_at = now(), result = jsonb_build_object('ok', true) where id = p_action returning * into a;
  exception when others then
    update public.agent_actions set status = 'failed', error = left(sqlerrm, 300), decided_by = auth.uid(), decided_at = now() where id = p_action returning * into a;
  end;
  perform public.log_audit(a.org_id, 'ai.action_' || a.status, 'agent_action', a.id::text, jsonb_build_object('tool', a.tool));
  return a;
end; $$;

revoke execute on function public.create_api_token(uuid, text, text, text, int) from public, anon;
grant execute on function public.create_api_token(uuid, text, text, text, int) to authenticated;
revoke execute on function public.revoke_api_token(uuid) from public, anon;
grant execute on function public.revoke_api_token(uuid) to authenticated;
-- the MCP route calls without a session; the key itself is the credential
grant execute on function public.mcp_call(text, text, jsonb) to anon, authenticated;
revoke execute on function public.decide_agent_action(uuid, boolean) from public, anon;
grant execute on function public.decide_agent_action(uuid, boolean) to authenticated;
