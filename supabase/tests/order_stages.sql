-- Order stages per field (M44): field from the category, stage follows status changes made the old way, moving to a stage
-- advances the status through the normal transitions, never backwards, shipping-only stages, the customer completes,
-- who may move stages, who may see them. Always rolls back.
do $$
declare
  u_v uuid := gen_random_uuid(); u_b uuid := gen_random_uuid(); u_x uuid := gen_random_uuid();
  org_v uuid; org_b uuid; org_x uuid; a uuid; d uuid; p uuid; ok boolean; n int; v text; checks int := 0;
begin
  update public.feature_flags set enabled = true where key = 'auth.signup_open';
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_v, 'v-st@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_b, 'b-st@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_x, 'x-st@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select (public.create_organization('Print S', 'print-s-st', '{print_house}')).id into org_v;
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  select (public.create_organization('Cafe S', 'cafe-s-st', '{customer}')).id into org_b;
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  select (public.create_organization('Other S', 'other-s-st', '{print_house}')).id into org_x;
  execute 'reset role';

  -- 1. field from the root category
  if public.field_of_category((select id from public.categories where slug = 'print' and parent_id is null)) <> 'print' then raise exception 'FAIL print field'; end if;
  if public.field_of_category((select c.id from public.categories c join public.categories r on r.id = c.parent_id where r.slug = 'graphic-design' limit 1)) <> 'design' then raise exception 'FAIL design sub-category field'; end if;
  checks := checks + 2;

  -- 2. first item sets the field; stage starts at the status's first stage
  insert into public.orders(buyer_org_id, buyer_user_id, vendor_org_id, status, fulfillment, subtotal, vat_exempt, vat, total, commission_bps, commission, lead_days)
  values (org_b, u_b, org_v, 'accepted', 'shipping', 100000, false, 18000, 118000, 1000, 10000, 4) returning id into a;
  insert into public.order_items(order_id, category_id, title, selection, price, price_lines, lead_days)
  values (a, (select id from public.categories where slug = 'print' and parent_id is null), 'Flyers', '{}', 100000, '[]', 4);
  if (select field from public.orders where id = a) <> 'print' or (select stage from public.orders where id = a) <> 'awaiting_file' then raise exception 'FAIL first item sets field and stage'; end if;
  update public.orders set stage = 'nonsense' where id = a;
  if (select stage from public.orders where id = a) <> 'awaiting_file' then raise exception 'FAIL invalid stage corrected'; end if;
  insert into public.orders(buyer_org_id, buyer_user_id, vendor_org_id, status, fulfillment, subtotal, vat_exempt, vat, total, commission_bps, commission, lead_days, field, stage)
  values (org_b, u_b, org_v, 'accepted', 'pickup', 100000, false, 18000, 118000, 1000, 10000, 4, 'design', 'brief_received') returning id into d;
  insert into public.orders(buyer_org_id, buyer_user_id, vendor_org_id, status, fulfillment, subtotal, vat_exempt, vat, total, commission_bps, commission, lead_days, field, stage)
  values (org_b, u_b, org_v, 'pending_vendor', 'pickup', 1000, false, 180, 1180, 1000, 100, 4, 'print', 'received') returning id into p;
  checks := checks + 2;
  execute 'set local role authenticated';

  -- 3. vendor moves a print order forward through statuses; never back; shipping stage; customer completes
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  perform public.set_order_stage(a, 'quality_check', 'Colors checked against proof');
  if (select status from public.orders where id = a) <> 'in_production' or (select stage from public.orders where id = a) <> 'quality_check' then raise exception 'FAIL to quality check'; end if;
  select count(*) into n from public.order_events where order_id = a and note like 'stage:quality_check%Colors checked%'; if n <> 1 then raise exception 'FAIL stage event'; end if;
  perform public.set_order_stage(a, 'in_production');
  if (select stage from public.orders where id = a) <> 'in_production' then raise exception 'FAIL back within the same status'; end if;
  begin perform public.set_order_stage(a, 'file_check'); ok := false; exception when others then ok := sqlerrm like '%cannot go back%'; end;
  if not ok then raise exception 'FAIL back to earlier status'; end if;
  perform public.set_order_stage(a, 'shipped');
  if (select status from public.orders where id = a) <> 'shipped' then raise exception 'FAIL shipped (via ready)'; end if;
  select count(*) into n from public.order_events where order_id = a and to_status = 'ready'; if n <> 1 then raise exception 'FAIL passed through ready'; end if;
  begin perform public.set_order_stage(a, 'completed'); ok := false; exception when others then ok := sqlerrm like '%customer%'; end;
  if not ok then raise exception 'FAIL vendor completes'; end if;
  begin perform public.set_order_stage(a, 'sketch'); ok := false; exception when others then ok := sqlerrm like '%unknown stage%'; end;
  if not ok then raise exception 'FAIL stage of another field'; end if;
  checks := checks + 7;

  -- 4. design loop: feedback ↔ revisions within production; pickup can't ship; not before accepting
  perform public.set_order_stage(d, 'feedback');
  if (select status from public.orders where id = d) <> 'in_production' then raise exception 'FAIL design status'; end if;
  perform public.set_order_stage(d, 'revisions'); perform public.set_order_stage(d, 'feedback');
  if (select stage from public.orders where id = d) <> 'feedback' then raise exception 'FAIL design loop'; end if;
  if (select waiting_on from public.order_flow_stages where field = 'design' and key = 'feedback') <> 'customer' then raise exception 'FAIL waiting on customer'; end if;
  begin perform public.set_order_stage(p, 'file_check'); ok := false; exception when others then ok := sqlerrm like '%not in progress%'; end;
  if not ok then raise exception 'FAIL stage before accepting'; end if;
  perform public.transition_order(p, 'accepted', null);
  if (select stage from public.orders where id = p) <> 'awaiting_file' then raise exception 'FAIL old-way transition syncs the stage'; end if;
  begin perform public.set_order_stage(p, 'shipped'); ok := false; exception when others then ok := sqlerrm like '%not a shipping order%'; end;
  if not ok then raise exception 'FAIL pickup shipped'; end if;
  checks := checks + 6;

  -- 5. buyer sees the stages but can't move them; outsider sees nothing
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.order_stages(d) where state = 'current' and key = 'feedback'; if n <> 1 then raise exception 'FAIL buyer sees current'; end if;
  select count(*) into n from public.order_stages(d) where state = 'done'; if n <> 4 then raise exception 'FAIL done stages %', n; end if;
  begin perform public.set_order_stage(d, 'revisions'); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL buyer moves stage'; end if;
  perform public.transition_order(a, 'completed', null);
  if (select stage from public.orders where id = a) <> 'completed' then raise exception 'FAIL completed stage'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  select count(*) into n from public.order_stages(d); if n <> 0 then raise exception 'FAIL outsider sees stages'; end if;
  begin perform public.set_order_stage(d, 'revisions'); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL outsider moves stage'; end if;
  checks := checks + 6;
  execute 'reset role';
  raise exception 'ORDER STAGES TESTS PASSED (% checks)', checks;
end $$;
