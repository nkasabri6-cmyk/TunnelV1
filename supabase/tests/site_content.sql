-- Site content (M54): only TUNNEL admins create/edit banners and landing pages (logged); the public sees only active
-- banners inside their dates and published pages; blocks are validated; internal links only. Always rolls back.
do $$
declare
  u_a uuid := gen_random_uuid(); u_s uuid := gen_random_uuid(); u_v uuid := gen_random_uuid();
  bn uuid; bn_old uuid; lp uuid; n int; ok boolean; checks int := 0;
begin
  update public.feature_flags set enabled = true where key = 'auth.signup_open';
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_a, 'a-site@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_s, 's-site@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_v, 'v-site@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  update public.profiles set platform_role = 'admin' where id = u_a;
  update public.profiles set platform_role = 'support' where id = u_s;
  execute 'set local role authenticated';

  -- 1. ordinary users and support can't create content
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  begin insert into public.site_banners(placement, title, active) values ('home_top', '{"he":"x"}', true); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL user creates banner'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_s, 'role', 'authenticated')::text, true);
  begin insert into public.landing_pages(slug, title) values ('x', '{"he":"x"}'); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL support creates page'; end if;
  checks := checks + 2;

  -- 2. admin: banners with validation
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated')::text, true);
  begin insert into public.site_banners(placement, title, href, active) values ('home_top', '{"he":"x"}', 'https://evil.example', true); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL external link'; end if;
  begin insert into public.site_banners(placement, title, active) values ('category', '{"he":"x"}', true); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL category banner without category'; end if;
  insert into public.site_banners(placement, title, body, cta, href, active) values ('home_top', '{"he":"מבצע חורף","en":"Winter deals"}', '{"he":"עד 20% הנחה"}', '{"he":"לכל המבצעים"}', '/l/winter', true) returning id into bn;
  insert into public.site_banners(placement, title, active, starts_on, ends_on) values ('home_top', '{"he":"ישן"}', true, current_date - 30, current_date - 1) returning id into bn_old;
  insert into public.site_banners(placement, title, active) values ('home_mid', '{"he":"טיוטה"}', false);
  if not exists (select 1 from public.audit_logs where action = 'content.insert' and entity = 'site_banners' and entity_id = bn::text) then raise exception 'FAIL audit'; end if;
  checks := checks + 3;

  -- 3. landing pages: invalid blocks refused, published only for the public
  begin insert into public.landing_pages(slug, title, sections) values ('bad', '{"he":"x"}', '[{"type":"script"}]'); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL invalid block'; end if;
  begin insert into public.landing_pages(slug, title) values ('Bad Slug', '{"he":"x"}'); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL invalid slug'; end if;
  insert into public.landing_pages(slug, kind, status, title, sections) values ('open-a-business', 'solution', 'published', '{"he":"פותחים עסק"}',
    '[{"type":"text","body":{"he":"כל מה שצריך"}},{"type":"businesses","items":["graphic_designer","print_house"]},{"type":"deals"}]') returning id into lp;
  insert into public.landing_pages(slug, title) values ('draft-page', '{"he":"טיוטה"}');
  insert into public.landing_pages(slug, kind, status, title, starts_on) values ('future-promo', 'promotion', 'published', '{"he":"בקרוב"}', current_date + 10);
  checks := checks + 2;

  -- 4. the public
  execute 'set local role anon'; perform set_config('request.jwt.claims', '{}', true);
  select count(*) into n from public.site_banners; if n <> 1 then raise exception 'FAIL public banners %', n; end if;
  select count(*) into n from public.landing_pages; if n <> 1 then raise exception 'FAIL public pages %', n; end if;
  begin update public.landing_pages set status = 'draft' where id = lp; get diagnostics n = row_count; ok := n = 0; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL anon edits'; end if;
  checks := checks + 3;

  execute 'reset role';
  raise exception 'SITE CONTENT TESTS PASSED (% checks)', checks;
end $$;
