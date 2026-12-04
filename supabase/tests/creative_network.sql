-- Creative Network (M39): feed shows only published work of live businesses with real counts; likes, collections,
-- follows and comments are per user; credits show only once accepted; owners hide comments. Always rolls back.
do $$
declare
  u_v uuid := gen_random_uuid(); u_w uuid := gen_random_uuid(); u_b uuid := gen_random_uuid();
  org_v uuid; org_w uuid; it uuid; it2 uuid; col uuid; cm uuid; r record; ok boolean; n int; checks int := 0;
begin
  update public.feature_flags set enabled = true where key = 'auth.signup_open';
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_v, 'cv@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_w, 'cw2@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_b, 'cb2@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select (public.create_organization('Studio V', 'studio-v', '{graphic_designer}')).id into org_v;
  perform set_config('request.jwt.claims', json_build_object('sub', u_w, 'role', 'authenticated')::text, true);
  select (public.create_organization('Print W', 'print-w2', '{print_house}')).id into org_w;
  execute 'reset role';
  perform set_config('tunnel.internal', 'on', true);
  update public.organizations set vendor_status = 'approved' where id in (org_v, org_w);
  perform set_config('tunnel.internal', 'off', true);
  insert into public.portfolio_items(org_id, title, images, published) values (org_v, 'Bakery brand', array[org_v || '/a.jpg'], true) returning id into it;
  insert into public.portfolio_items(org_id, title, images, published) values (org_v, 'Unpublished', array[org_v || '/b.jpg'], false) returning id into it2;

  -- 1. feed: anon sees published only, zero counts
  execute 'set local role anon'; perform set_config('request.jwt.claims', '{}', true);
  select count(*) into n from public.work_feed(null, 'recent', false, null, 50, 0) f where f.org_id = org_v;
  if n <> 1 then raise exception 'FAIL feed published only %', n; end if;
  checks := checks + 1;
  execute 'reset role'; execute 'set local role authenticated';

  -- 2. buyer likes, saves to a collection, follows, comments; can't like unpublished; can't follow self
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  insert into public.work_likes(user_id, item_id) values (u_b, it);
  begin insert into public.work_likes(user_id, item_id) values (u_b, it2); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL like unpublished'; end if;
  insert into public.work_collections(user_id, name) values (u_b, 'Branding ideas') returning id into col;
  insert into public.work_saves(collection_id, item_id) values (col, it);
  insert into public.org_follows(user_id, org_id) values (u_b, org_v);
  insert into public.work_comments(item_id, user_id, body) values (it, u_b, 'Beautiful work!') returning id into cm;
  select * into r from public.work_feed(null, 'recent', true, null, 50, 0) f where f.id = it;
  if r.likes <> 1 or r.comments <> 1 or not r.liked then raise exception 'FAIL counts %', row_to_json(r); end if;
  if (public.org_social_counts(org_v)->>'followers')::int <> 1 then raise exception 'FAIL followers'; end if;
  checks := checks + 4;
  -- someone else can't see my collections or remove my like
  perform set_config('request.jwt.claims', json_build_object('sub', u_w, 'role', 'authenticated')::text, true);
  select count(*) into n from public.work_collections; if n <> 0 then raise exception 'FAIL collections leak'; end if;
  delete from public.work_likes where user_id = u_b;
  begin insert into public.org_follows(user_id, org_id) values (u_w, org_w); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL follow own business'; end if;
  begin perform public.hide_work_comment(cm, true); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL stranger hides'; end if;
  checks := checks + 3;
  execute 'reset role';
  if (select count(*) from public.work_likes where user_id = u_b) <> 1 then raise exception 'FAIL like removed by other'; end if;
  execute 'set local role authenticated';

  -- 3. credits: owner tags W; hidden until W accepts
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  insert into public.work_credits(item_id, org_id, role) values (it, org_w, 'Printing');
  perform public.hide_work_comment(cm, true);
  execute 'set local role anon'; perform set_config('request.jwt.claims', '{}', true);
  select count(*) into n from public.work_credits where item_id = it; if n <> 0 then raise exception 'FAIL pending credit public'; end if;
  select count(*) into n from public.work_comments where item_id = it; if n <> 0 then raise exception 'FAIL hidden comment public'; end if;
  execute 'reset role'; execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_w, 'role', 'authenticated')::text, true);
  perform public.answer_work_credit(it, org_w, true);
  execute 'set local role anon'; perform set_config('request.jwt.claims', '{}', true);
  select count(*) into n from public.work_credits where item_id = it; if n <> 1 then raise exception 'FAIL accepted credit'; end if;
  checks := checks + 3;
  execute 'reset role';
  raise exception 'CREATIVE NETWORK TESTS PASSED (% checks)', checks;
end $$;
