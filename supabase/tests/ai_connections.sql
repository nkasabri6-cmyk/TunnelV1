-- AI connections (M36): keys stored as hashes, calls run as the key's creator, read vs act scope, sensitive actions
-- wait for human approval, revocation and membership loss end access, every call is logged. Always rolls back.
do $$
declare
  u_v uuid := gen_random_uuid(); u_m uuid := gen_random_uuid(); u_x uuid := gen_random_uuid();
  org_v uuid; org_b uuid; org_x uuid; ord uuid; kr jsonb; ka jsonb; r jsonb; ok boolean; n int; checks int := 0; act uuid; a public.agent_actions; num text;
begin
  update public.feature_flags set enabled = true where key = 'auth.signup_open';
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_v, 'av@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_m, 'am@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_x, 'ax@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select (public.create_organization('AI Vendor', 'ai-vendor', '{print_house}')).id into org_v;
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  select (public.create_organization('AI Other', 'ai-other', '{customer}')).id into org_x;
  select (public.create_organization('AI Buyer', 'ai-buyer', '{customer}')).id into org_b;
  execute 'reset role';
  insert into public.orders(buyer_org_id, buyer_user_id, vendor_org_id, status, fulfillment, subtotal, vat_exempt, vat, total, commission_bps, commission, lead_days)
  values (org_b, u_x, org_v, 'pending_vendor', 'pickup', 100000, false, 18000, 118000, 1000, 10000, 3) returning id, number into ord, num;

  -- 1. only managers create keys; the secret is returned once and only its hash is stored
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  begin perform public.create_api_token(org_v, 'Mine', 'claude', 'act', 30); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL outsider key'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  kr := public.create_api_token(org_v, 'Claude read', 'claude', 'read', 30);
  ka := public.create_api_token(org_v, 'ChatGPT act', 'chatgpt', 'act', 30);
  if (kr->>'secret') not like 'tnl_%' or char_length(kr->>'secret') < 60 then raise exception 'FAIL secret format'; end if;
  if exists (select 1 from public.api_tokens where token_hash = kr->>'secret' or prefix = kr->>'secret') then raise exception 'FAIL secret stored'; end if;
  checks := checks + 3;

  -- 2. anonymous caller with the key: reads work; wrong key refused; outsider can't read the keys table
  execute 'reset role'; execute 'set local role anon';
  perform set_config('request.jwt.claims', '{}', true);
  r := public.mcp_call(kr->>'secret', 'workspace_summary', '{}');
  if (r->>'workspace') <> 'AI Vendor' or (r->>'waiting_for_you')::int <> 1 then raise exception 'FAIL summary %', r; end if;
  r := public.mcp_call(kr->>'secret', 'list_orders', '{}');
  if jsonb_typeof(r) <> 'array' or jsonb_array_length(r) <> 1 or (r->0->>'role') <> 'selling' then raise exception 'FAIL list orders %', r; end if;
  r := public.mcp_call(kr->>'secret', 'get_order', jsonb_build_object('number', num));
  if (r->>'total_ils')::numeric <> 1180 then raise exception 'FAIL get order %', r; end if;
  begin perform public.mcp_call('tnl_wrong', 'workspace_summary', '{}'); ok := false; exception when others then ok := sqlerrm like '%invalid key%'; end;
  if not ok then raise exception 'FAIL wrong key'; end if;
  checks := checks + 4;

  -- 3. read key cannot act; act key creates a task; sensitive action only requested
  r := public.mcp_call(kr->>'secret', 'create_task', '{"title":"Call the customer"}');
  if (r->>'error') <> 'read-only key' then raise exception 'FAIL read key acted %', r; end if;
  r := public.mcp_call(ka->>'secret', 'create_task', '{"title":"Call the customer","priority":"high"}');
  if coalesce((r->>'created')::boolean, false) is not true then raise exception 'FAIL task %', r; end if;
  execute 'reset role';
  if not exists (select 1 from public.tasks where id = (r->>'task_id')::uuid and created_by = u_v) then raise exception 'FAIL task owner'; end if;
  execute 'set local role anon';
  r := public.mcp_call(ka->>'secret', 'request_order_status', jsonb_build_object('number', num, 'status', 'accepted', 'note', 'files look fine'));
  if coalesce((r->>'approval_required')::boolean, false) is not true then raise exception 'FAIL approval %', r; end if;
  act := (r->>'action_id')::uuid;
  if (select status from public.orders where id = ord) <> 'pending_vendor' then raise exception 'FAIL AI changed order'; end if;
  r := public.mcp_call(ka->>'secret', 'unknown_tool', '{}');
  if (r->>'error') <> 'unknown tool' then raise exception 'FAIL unknown tool'; end if;
  checks := checks + 5;
  execute 'reset role';

  -- 4. approvals: outsider can't; the business approves → the order moves, as that person
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  begin perform public.decide_agent_action(act, true); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL outsider approves'; end if;
  select count(*) into n from public.agent_actions; if n <> 0 then raise exception 'FAIL outsider sees actions'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  a := public.decide_agent_action(act, true);
  if a.status <> 'executed' or (select status from public.orders where id = ord) is distinct from 'accepted' then raise exception 'FAIL approve % %', a.status, a.error; end if;
  begin perform public.decide_agent_action(act, true); ok := false; exception when others then ok := sqlerrm like '%already decided%'; end;
  if not ok then raise exception 'FAIL double approve'; end if;
  checks := checks + 4;

  -- 5. calls are logged; revoke ends access
  select count(*) into n from public.mcp_calls where org_id = org_v;
  if n < 7 or not exists (select 1 from public.mcp_calls c where c.org_id = org_v and not c.ok and c.tool = 'create_task') then raise exception 'FAIL log %', n; end if;
  perform public.revoke_api_token((select id from public.api_tokens where prefix = left(kr->>'secret', 12)));
  execute 'reset role'; execute 'set local role anon';
  begin perform public.mcp_call(kr->>'secret', 'workspace_summary', '{}'); ok := false; exception when others then ok := sqlerrm like '%invalid key%'; end;
  if not ok then raise exception 'FAIL revoked key works'; end if;
  checks := checks + 2;
  -- 6. creator leaves the workspace → the key stops working
  execute 'reset role';
  delete from public.memberships where org_id = org_v and user_id = u_v;
  execute 'set local role anon';
  begin perform public.mcp_call(ka->>'secret', 'workspace_summary', '{}'); ok := false; exception when others then ok := sqlerrm like '%invalid key%'; end;
  if not ok then raise exception 'FAIL ex-member key'; end if;
  checks := checks + 1;
  execute 'reset role';
  raise exception 'AI CONNECTIONS TESTS PASSED (% checks)', checks;
end $$;
