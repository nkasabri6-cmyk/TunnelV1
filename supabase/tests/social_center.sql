-- Social center (M38): drafts, review link without an account, approval, editing resets approval, manual publish log,
-- manual results only after publishing, report, connection status never set by users. Always rolls back.
do $$
declare
  u_a uuid := gen_random_uuid(); u_x uuid := gen_random_uuid(); org_a uuid; org_x uuid; cl uuid; post uuid; tok text; r jsonb; ok boolean; n int; checks int := 0; acc uuid;
begin
  update public.feature_flags set enabled = true where key = 'auth.signup_open';
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_a, 'sa@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_x, 'sx@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  select (public.create_organization('Soc Other', 'soc-other', '{social_manager}')).id into org_x;
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated')::text, true);
  select (public.create_organization('Soc Agency', 'soc-agency', '{social_manager}')).id into org_a;
  insert into public.contacts(org_id, name) values (org_a, 'Cafe Client') returning id into cl;

  -- 1. accounts: status can't be faked
  insert into public.social_accounts(org_id, client_id, network, handle, status) values (org_a, cl, 'instagram', 'cafe', 'connected') returning id into acc;
  if (select status from public.social_accounts where id = acc) <> 'not_connected' then raise exception 'FAIL fake connected'; end if;
  update public.social_accounts set status = 'connected' where id = acc;
  if (select status from public.social_accounts where id = acc) <> 'not_connected' then raise exception 'FAIL fake connected update'; end if;
  checks := checks + 2;

  -- 2. draft; foreign media refused; status can't be set directly
  begin insert into public.social_posts(org_id, title, body, networks, media) values (org_a, 'Bad', 'x', '{instagram}', array[org_x || '/social/a.jpg']); ok := false; exception when others then ok := sqlerrm like '%belong%'; end;
  if not ok then raise exception 'FAIL foreign media'; end if;
  insert into public.social_posts(org_id, client_id, title, body, networks, status, published) values (org_a, cl, 'Launch', 'New menu!', '{instagram,facebook}', 'published', '{"instagram":{}}') returning id into post;
  if (select status from public.social_posts where id = post) <> 'draft' or (select published from public.social_posts where id = post) <> '{}' then raise exception 'FAIL draft guard'; end if;
  begin perform public.social_mark_published(post, 'instagram', 'https://instagram.com/p/1'); ok := false; exception when others then ok := sqlerrm like '%approve first%'; end;
  if not ok then raise exception 'FAIL publish before approval'; end if;
  checks := checks + 3;

  -- 3. review link: outsider can't create; anonymous client sees and asks for changes; then approves after edit
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  begin perform public.social_request_review(post); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL outsider review link'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated')::text, true);
  tok := public.social_request_review(post);
  if (select review_token_hash from public.social_posts where id = post) = tok then raise exception 'FAIL token stored'; end if;
  execute 'reset role'; execute 'set local role anon';
  r := public.social_review_get(tok);
  if (r->>'title') <> 'Launch' or (r->>'client') <> 'Cafe Client' then raise exception 'FAIL review get %', r; end if;
  if public.social_review_get('rv_wrong') is not null then raise exception 'FAIL wrong token'; end if;
  begin perform public.social_review_decide(tok, 'changes', 'Dana', ''); ok := false; exception when others then ok := sqlerrm like '%comment required%'; end;
  if not ok then raise exception 'FAIL changes need comment'; end if;
  perform public.social_review_decide(tok, 'changes', 'Dana', 'Add the price please');
  begin perform public.social_review_decide(tok, 'approved', 'Dana', null); ok := false; exception when others then ok := sqlerrm like '%already decided%'; end;
  if not ok then raise exception 'FAIL double decision'; end if;
  execute 'reset role'; execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated')::text, true);
  if (select status from public.social_posts where id = post) <> 'changes_requested' then raise exception 'FAIL changes status'; end if;
  update public.social_posts set body = 'New menu! From 39 ILS' where id = post;
  tok := public.social_request_review(post);
  execute 'reset role'; execute 'set local role anon';
  perform public.social_review_decide(tok, 'approved', 'Dana', 'Great');
  execute 'reset role'; execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated')::text, true);
  if (select status from public.social_posts where id = post) <> 'approved' then raise exception 'FAIL approved'; end if;
  checks := checks + 7;

  -- 4. editing an approved post sends it back to draft
  update public.social_posts set body = 'New menu! From 35 ILS' where id = post;
  if (select status from public.social_posts where id = post) <> 'draft' then raise exception 'FAIL edit resets'; end if;
  perform public.social_approve_internal(post, 'price fixed');
  checks := checks + 1;

  -- 5. manual publish log; metrics only where published; report
  begin perform public.social_mark_published(post, 'tiktok', 'https://tiktok.com/x'); ok := false; exception when others then ok := sqlerrm like '%network not in post%'; end;
  if not ok then raise exception 'FAIL other network'; end if;
  begin perform public.social_add_metrics(post, 'instagram', '{"likes":10}'); ok := false; exception when others then ok := sqlerrm like '%not published%'; end;
  if not ok then raise exception 'FAIL metrics before publish'; end if;
  perform public.social_mark_published(post, 'instagram', 'https://instagram.com/p/abc');
  if (select status from public.social_posts where id = post) <> 'approved' then raise exception 'FAIL partial publish'; end if;
  perform public.social_mark_published(post, 'facebook', 'https://facebook.com/p/abc');
  if (select status from public.social_posts where id = post) <> 'published' then raise exception 'FAIL all published'; end if;
  perform public.social_add_metrics(post, 'instagram', '{"reach":1200,"likes":80,"comments":6,"shares":4,"saves":9}');
  r := public.social_report(org_a, current_date - 30, current_date + 1, cl);
  if (r->>'posts')::int <> 1 or (r->'by_network'->0->>'likes')::int <> 80 or not (r->'by_network'->0->>'manual')::boolean then raise exception 'FAIL report %', r; end if;
  checks := checks + 6;

  -- 6. outsider sees nothing
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  select count(*) into n from public.social_posts; if n <> 0 then raise exception 'FAIL outsider sees posts'; end if;
  begin perform public.social_report(org_a, current_date - 30, current_date); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL outsider report'; end if;
  checks := checks + 2;
  execute 'reset role';
  raise exception 'SOCIAL CENTER TESTS PASSED (% checks)', checks;
end $$;
