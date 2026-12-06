-- Brief workflow (M66): dedicated briefs per field; the business asks for missing details (only on its own open
-- orders); the buyer completes the brief (required fields enforced, only while the order is being prepared);
-- strangers can do neither; both sides are notified. Always rolls back.
do $$
declare
  u_v uuid := gen_random_uuid(); u_x uuid := gen_random_uuid(); u_c uuid := gen_random_uuid();
  org_v uuid; org_x uuid; org_c uuid; cat uuid; o1 uuid; it uuid; n int; checks int := 0;
begin
  -- dedicated templates exist for every creative field the requirements list
  select count(*) into n from public.categories c
   where c.slug in ('graphic-design','branding','presentations','illustration','packaging-design','packaging','promo-products','strategy','direct-marketing','ai-creative','audio-music','templates-assets')
     and exists (select 1 from public.brief_templates b where b.category_id = c.id);
  if n <> 12 then raise exception 'FAIL dedicated briefs: %', n; end if; checks := checks + 1;
  if (select count(*) from jsonb_array_elements(public.brief_for_category((select id from public.categories where slug='presentations'))->'fields') f where f->>'key' = 'slides') <> 1
    then raise exception 'FAIL presentations brief has no slide count'; end if; checks := checks + 1;
  -- every top-level field resolves to its own brief, and every question is written in Hebrew, Arabic and English
  select count(*) into n from public.categories c where c.parent_id is null and not exists (select 1 from public.brief_templates b where b.category_id = c.id);
  if n > 0 then raise exception 'FAIL % fields without a brief', n; end if; checks := checks + 1;
  select count(*) into n from public.brief_templates b, jsonb_array_elements(b.fields) f
   where coalesce(f->'label'->>'he', '') = '' or coalesce(f->'label'->>'ar', '') = '' or coalesce(f->'label'->>'en', '') = '';
  if n > 0 then raise exception 'FAIL % brief questions missing a language', n; end if; checks := checks + 1;

  update public.feature_flags set enabled = true where key in ('auth.signup_open');
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_v, 'bv@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_x, 'bx@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_c, 'bc@t.test', 'authenticated', 'authenticated', '{"full_name":"Brief Customer"}', '00000000-0000-0000-0000-000000000000');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select (public.create_organization('Brief Studio', 'brief-studio', '{graphic_designer}')).id into org_v;
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  select (public.create_organization('Other Studio', 'other-brief-studio', '{graphic_designer}')).id into org_x;
  perform set_config('request.jwt.claims', json_build_object('sub', u_c, 'role', 'authenticated')::text, true);
  select (public.create_organization('Brief Customer', 'brief-cust', '{customer}')).id into org_c;
  execute 'reset role';
  select id into cat from public.categories where slug = 'presentations';
  perform set_config('tunnel.internal', 'on', true);
  insert into public.orders(vendor_org_id, buyer_org_id, buyer_user_id, status, fulfillment, subtotal, vat_exempt, vat, total, commission_bps, commission, lead_days)
  values (org_v, org_c, u_c, 'accepted', 'digital', 50000, false, 9000, 59000, 1000, 5000, 5) returning id into o1;
  insert into public.order_items(order_id, category_id, title, price, selection, price_lines, lead_days, brief)
  values (o1, cat, 'Pitch deck', 50000, '{}', '[]', 5, '{"goal":"Investors"}') returning id into it;
  perform set_config('tunnel.internal', 'off', true);

  execute 'set local role authenticated';
  -- a stranger business cannot ask
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  begin perform public.request_order_info(o1, 'How many slides?'); raise exception 'FAIL stranger asked'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  checks := checks + 1;
  -- the business asks; an empty note is refused
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  begin perform public.request_order_info(o1, ' '); raise exception 'FAIL empty note'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform public.request_order_info(o1, 'How many slides and which tool?');
  checks := checks + 1;
  -- the business cannot rewrite the customer's brief
  begin perform public.update_order_brief(it, '{"goal":"x"}'); raise exception 'FAIL vendor edited brief'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  checks := checks + 1;
  -- the customer: incomplete brief refused with the missing keys, a complete one saved
  perform set_config('request.jwt.claims', json_build_object('sub', u_c, 'role', 'authenticated')::text, true);
  begin perform public.update_order_brief(it, '{"goal":"Investors"}'); raise exception 'FAIL incomplete accepted';
  exception when others then if sqlerrm not like 'brief incomplete:%slides%' then raise exception 'FAIL wrong error: %', sqlerrm; end if; end;
  perform public.update_order_brief(it, '{"goal":"Investors","slides":"12","tool":"pptx","content_ready":"yes","language":"he"}');
  execute 'reset role';
  if (select brief->>'slides' from public.order_items where id = it) <> '12' then raise exception 'FAIL brief not saved'; end if;
  checks := checks + 1;
  if (select count(*) from public.order_events where order_id = o1 and (note like 'brief:info_requested:%How many slides%' or note = 'brief:updated')) <> 2
    then raise exception 'FAIL events'; end if; checks := checks + 1;
  if (select count(*) from public.email_outbox where template_key = 'order.changed' and to_user = u_c) < 1 then raise exception 'FAIL customer not notified'; end if;
  checks := checks + 1;
  -- once delivered, neither side can change anything
  perform set_config('tunnel.internal', 'on', true);
  update public.orders set status = 'delivered' where id = o1;
  perform set_config('tunnel.internal', 'off', true);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_c, 'role', 'authenticated')::text, true);
  begin perform public.update_order_brief(it, '{"goal":"Investors","slides":"9","tool":"pptx","content_ready":"yes","language":"he"}'); raise exception 'FAIL closed edit';
  exception when others then if sqlerrm not like '%closed%' then raise exception 'FAIL closed: %', sqlerrm; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  begin perform public.request_order_info(o1, 'one more'); raise exception 'FAIL closed ask';
  exception when others then if sqlerrm not like '%closed%' then raise exception 'FAIL closed ask: %', sqlerrm; end if; end;
  execute 'reset role';
  checks := checks + 1;
  raise exception 'BRIEF WORKFLOW TESTS PASSED (% checks)', checks;
end $$;
