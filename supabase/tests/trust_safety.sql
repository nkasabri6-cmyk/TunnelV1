-- Trust and safety (M48): reports are visible only to the reporter and moderators, one open report per item, hidden
-- items can't be reported, moderators hide or dismiss (all open reports close together, logged), a blocked conversation
-- refuses messages from the other side, comment spam limits. Always rolls back.
do $$
declare
  u_v uuid := gen_random_uuid(); u_b uuid := gen_random_uuid(); u_x uuid := gen_random_uuid(); u_m uuid := gen_random_uuid();
  org_v uuid; org_b uuid; it uuid; cm uuid; conv uuid; res jsonb; rep uuid; ok boolean; n int; i int; checks int := 0;
begin
  update public.feature_flags set enabled = true where key = 'auth.signup_open';
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_v, 'ts-v@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_b, 'ts-b@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_x, 'ts-x@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_m, 'ts-m@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select (public.create_organization('Studio TS', 'studio-ts', '{graphic_designer}')).id into org_v;
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  select (public.create_organization('Buyer TS', 'buyer-ts', '{}')).id into org_b;
  execute 'reset role';
  perform set_config('tunnel.internal', 'on', true);
  update public.organizations set vendor_status = 'approved' where id = org_v;
  perform set_config('request.jwt.claims', '', true);
  update public.profiles set platform_role = 'moderator' where id = u_m;
  perform set_config('tunnel.internal', 'off', true);
  insert into public.portfolio_items(org_id, title, images, published) values (org_v, 'Logo work', array[org_v || '/a.jpg'], true) returning id into it;

  -- 1. the buyer comments, then reports the work; a second report on the same item is not duplicated
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  insert into public.work_comments(item_id, user_id, body) values (it, u_b, 'Nice work') returning id into cm;
  res := public.report_content('work', it, 'copyright', 'This is my logo');
  if not (res->>'ok')::boolean then raise exception 'FAIL report %', res; end if;
  rep := (res->>'id')::uuid;
  res := public.report_content('work', it, 'spam', null);
  if not coalesce((res->>'already')::boolean, false) then raise exception 'FAIL duplicate open report %', res; end if;
  res := public.report_content('work', gen_random_uuid(), 'spam', null);
  if res->>'error' <> 'not_found' then raise exception 'FAIL unknown target %', res; end if;
  res := public.report_content('work', it, 'nonsense', null);
  if res->>'error' <> 'invalid' then raise exception 'FAIL invalid reason'; end if;
  select count(*) into n from public.content_reports; if n <> 1 then raise exception 'FAIL reporter sees own %', n; end if;
  checks := checks + 5;

  -- 2. another person reports the same work; neither sees the other's report; no direct insert
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  res := public.report_content('comment', cm, 'spam', null);
  res := public.report_content('work', it, 'offensive', null);
  select count(*) into n from public.content_reports; if n <> 2 then raise exception 'FAIL x sees own only %', n; end if;
  begin insert into public.content_reports(kind, target_id, reporter_id, reason) values ('work', it, u_x, 'spam'); ok := false;
  exception when others then ok := true; end;
  if not ok then raise exception 'FAIL direct insert'; end if;
  select count(*) into n from public.admin_reports('open', 100); if n <> 0 then raise exception 'FAIL non-staff queue'; end if;
  begin perform public.resolve_report(rep, 'hide', null); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL non-staff resolve'; end if;
  checks := checks + 4;

  -- 3. the moderator sees the queue with labels and counts, hides the work: both open reports close, logged
  perform set_config('request.jwt.claims', json_build_object('sub', u_m, 'role', 'authenticated')::text, true);
  select count(*) into n from public.admin_reports('open', 100); if n <> 3 then raise exception 'FAIL queue %', n; end if;
  select open_reports into n from public.admin_reports('open', 100) where id = rep; if n <> 2 then raise exception 'FAIL open count %', n; end if;
  if (select label from public.admin_reports('open', 100) where id = rep) <> 'Logo work' then raise exception 'FAIL label'; end if;
  perform public.resolve_report(rep, 'hide', 'Copyright confirmed');
  select count(*) into n from public.admin_reports('open', 100); if n <> 1 then raise exception 'FAIL closed together %', n; end if;
  execute 'reset role';
  if (select published from public.portfolio_items where id = it) then raise exception 'FAIL work not hidden'; end if;
  if not exists (select 1 from public.audit_logs where action = 'moderation.hide' and entity_id = it::text) then raise exception 'FAIL audit'; end if;
  checks := checks + 5;

  -- 4. hidden work can't be reported again; dismissing a comment report keeps the comment
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  res := public.report_content('work', it, 'spam', null);
  if res->>'error' <> 'not_found' then raise exception 'FAIL hidden reportable %', res; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_m, 'role', 'authenticated')::text, true);
  perform public.resolve_report((select id from public.admin_reports('open', 10) limit 1), 'dismiss', null);
  execute 'reset role';
  if (select hidden from public.work_comments where id = cm) then raise exception 'FAIL dismiss hid comment'; end if;
  if (select status from public.content_reports where kind = 'comment') <> 'dismissed' then raise exception 'FAIL dismissed status'; end if;
  checks := checks + 3;

  -- 5. blocking a conversation: the other side can't write, the blocker can, unblock restores
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  conv := public.start_conversation(org_b, org_v, 'Question');
  perform public.send_message(conv, org_b, 'Hello');
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  perform public.block_conversation(conv, org_v, true);
  perform public.send_message(conv, org_v, 'Please stop');
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  begin perform public.send_message(conv, org_b, 'Again'); ok := false; exception when others then ok := sqlerrm = 'blocked'; end;
  if not ok then raise exception 'FAIL blocked send'; end if;
  begin perform public.block_conversation(conv, org_v, false); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL other side unblocks'; end if;
  res := public.report_content('conversation', conv, 'scam', null);
  if not (res->>'ok')::boolean then raise exception 'FAIL report conversation'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  perform public.block_conversation(conv, org_v, false);
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  perform public.send_message(conv, org_b, 'Thanks');
  checks := checks + 5;

  -- 6. comment spam: identical comment refused; more than 5 a minute refused
  execute 'reset role';
  perform set_config('tunnel.internal', 'on', true);
  update public.portfolio_items set published = true where id = it;
  perform set_config('tunnel.internal', 'off', true);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  begin insert into public.work_comments(item_id, user_id, body) values (it, u_b, 'nice work '); ok := false;
  exception when others then ok := sqlerrm = 'duplicate comment'; end;
  if not ok then raise exception 'FAIL duplicate comment'; end if;
  begin
    for i in 1..5 loop insert into public.work_comments(item_id, user_id, body) values (it, u_b, 'Comment ' || i); end loop; ok := false;
  exception when others then ok := sqlerrm = 'too many comments'; end;
  if not ok then raise exception 'FAIL rate limit'; end if;
  checks := checks + 2;

  execute 'reset role';
  raise exception 'TRUST SAFETY TESTS PASSED (% checks)', checks;
end $$;
