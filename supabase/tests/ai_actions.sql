-- AI actions (M40): new read tools respect permissions; drafts and records are created as the key's creator;
-- quotes, quote requests and product changes only run after a person approves. Always rolls back.
do $$
declare
  u_v uuid := gen_random_uuid(); u_b uuid := gen_random_uuid(); org_v uuid; org_b uuid; ka jsonb; kb jsonb; r jsonb; rfq uuid; act uuid; a public.agent_actions; off uuid; ok boolean; checks int := 0;
begin
  update public.feature_flags set enabled = true where key in ('auth.signup_open', 'marketplace.orders');
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_v, 'xv@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_b, 'xb@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select (public.create_organization('AI Studio', 'ai-studio', '{graphic_designer}')).id into org_v;
  ka := public.create_api_token(org_v, 'act', 'claude', 'act', 30);
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  select (public.create_organization('AI Cafe', 'ai-cafe', '{customer}')).id into org_b;
  kb := public.create_api_token(org_b, 'read', 'chatgpt', 'read', 30);
  execute 'reset role';
  perform set_config('tunnel.internal', 'on', true);
  update public.organizations set vendor_status = 'approved' where id = org_v;
  perform set_config('tunnel.internal', 'off', true);
  insert into public.offerings(org_id, category_id, kind, status, slug, title, config, price_from, published_at)
  select org_v, (select id from public.categories where slug = 'logo'), 'service', 'published', 'logo-x', 'Logo design', '{"pricing":{"mode":"fixed","unit":"piece","base_price":150000,"quantity":{"min":1,"max":1}}}', 150000, now() returning id into off;

  execute 'set local role anon'; perform set_config('request.jwt.claims', '{}', true);
  -- 1. read tools
  r := public.mcp_call(kb->>'secret', 'search_marketplace', '{"q":"Logo"}');
  if jsonb_typeof(r) <> 'array' or jsonb_array_length(r) < 1 then raise exception 'FAIL search %', r; end if;
  r := public.mcp_call(kb->>'secret', 'list_products', '{}');
  if (r->>'error') <> 'forbidden' then raise exception 'FAIL customer lists products %', r; end if;
  r := public.mcp_call(ka->>'secret', 'list_products', '{}');
  if jsonb_array_length(r) <> 1 then raise exception 'FAIL own products'; end if;
  r := public.mcp_call(ka->>'secret', 'sales_report', '{}');
  if r ? 'error' or not r ? 'months' then raise exception 'FAIL report %', r; end if;
  checks := checks + 4;

  -- 2. direct acts: client, project with plan tasks, social draft (never published); read key can't
  r := public.mcp_call(kb->>'secret', 'create_client', '{"name":"X"}');
  if (r->>'error') <> 'read-only key' then raise exception 'FAIL read key acted'; end if;
  r := public.mcp_call(ka->>'secret', 'create_client', '{"name":"Bakery Lev","email":"lev@bakery.test"}');
  if not (r->>'created')::boolean then raise exception 'FAIL client %', r; end if;
  r := public.mcp_call(ka->>'secret', 'create_project', jsonb_build_object('title', 'Q1 marketing plan', 'client_id', r->>'client_id', 'budget_ils', '4500',
        'tasks', jsonb_build_array(jsonb_build_object('title', 'Audit social accounts'), jsonb_build_object('title', 'Content calendar for January'))));
  if (r->>'tasks')::int <> 2 then raise exception 'FAIL plan tasks %', r; end if;
  r := public.mcp_call(ka->>'secret', 'draft_social_post', '{"title":"Winter launch","text":"Hello","networks":["instagram","myspace"]}');
  if (r->>'status') <> 'draft' then raise exception 'FAIL draft %', r; end if;
  execute 'reset role';
  if (select networks from public.social_posts where id = (r->>'post_id')::uuid) <> '{instagram}' or (select created_by from public.social_posts where id = (r->>'post_id')::uuid) <> u_v then raise exception 'FAIL draft row'; end if;
  if (select budget from public.projects where title = 'Q1 marketing plan') <> 450000 then raise exception 'FAIL budget agorot'; end if;
  checks := checks + 5;

  -- 3. sensitive: product update waits; approval runs it as the approver
  execute 'set local role anon'; perform set_config('request.jwt.claims', '{}', true);
  r := public.mcp_call(ka->>'secret', 'update_product', jsonb_build_object('product_id', off, 'status', 'draft'));
  act := (r->>'action_id')::uuid;
  execute 'reset role';
  if (select status from public.offerings where id = off) <> 'published' then raise exception 'FAIL AI changed product'; end if;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  begin perform public.decide_agent_action(act, true); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL outsider approves'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  a := public.decide_agent_action(act, true);
  if a.status <> 'executed' then raise exception 'FAIL approve product % %', a.status, a.error; end if;
  checks := checks + 3;

  -- 4. customer asks (via AI) for a quote → approval → real quote request; vendor's AI sends a quote → approval → real quote
  execute 'reset role'; execute 'set local role anon'; perform set_config('request.jwt.claims', '{}', true);
  r := public.mcp_call(kb->>'secret', 'request_quote', '{"category":"logo","title":"Logo for our cafe"}');
  if (r->>'error') <> 'read-only key' then raise exception 'FAIL read key requested'; end if;
  execute 'reset role'; execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  kb := public.create_api_token(org_b, 'act', 'chatgpt', 'act', 30);
  execute 'set local role anon'; perform set_config('request.jwt.claims', '{}', true);
  r := public.mcp_call(kb->>'secret', 'request_quote', '{"category":"logo","title":"Logo for our cafe","business_slug":"ai-studio","brief":{"business_name":"AI Cafe","industry":"Cafe","goal":"A warm, modern logo for signage and cups","uses":["signage"]}}');
  act := (r->>'action_id')::uuid;
  execute 'reset role'; execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  a := public.decide_agent_action(act, true);
  if a.status <> 'executed' then raise exception 'FAIL request quote % %', a.status, a.error; end if;
  select id into rfq from public.quote_requests where buyer_org_id = org_b and title = 'Logo for our cafe';
  if rfq is null then raise exception 'FAIL rfq created'; end if;
  execute 'reset role'; execute 'set local role anon'; perform set_config('request.jwt.claims', '{}', true);
  r := public.mcp_call(ka->>'secret', 'send_quote', jsonb_build_object('request_id', rfq, 'price_ils', '1800', 'lead_days', '5', 'deliverables', '3 concepts'));
  act := (r->>'action_id')::uuid;
  execute 'reset role'; execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  a := public.decide_agent_action(act, true);
  if a.status <> 'executed' then raise exception 'FAIL send quote % %', a.status, a.error; end if;
  execute 'reset role';
  if not exists (select 1 from public.quotes where request_id = rfq and vendor_org_id = org_v and price = 180000) then raise exception 'FAIL quote row'; end if;
  checks := checks + 4;
  raise exception 'AI ACTIONS TESTS PASSED (% checks)', checks;
end $$;
