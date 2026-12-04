-- Lead forms (M57): only the team manages forms; anonymous visitors submit to a live business's active form; each
-- submission is a lead + deal with its UTM source; validation, honeypot and per-visitor limit; conversions and cost
-- per customer for the team only. Always rolls back.
do $$
declare
  u_o uuid := gen_random_uuid(); u_x uuid := gen_random_uuid(); u_s uuid := gen_random_uuid();
  org uuid; org_x uuid; app uuid; cat uuid; frm uuid; r jsonb; n int; ok boolean; checks int := 0;
begin
  update public.feature_flags set enabled = true where key = 'auth.signup_open';
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_o, 'o-lf@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_x, 'x-lf@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_s, 's-lf@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  update public.profiles set platform_role = 'admin' where id = u_s;
  select id into cat from public.categories where slug = 'logo-design' limit 1;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  select (public.create_organization('Other X', 'other-x-lf', '{customer}')).id into org_x;
  perform set_config('request.jwt.claims', json_build_object('sub', u_o, 'role', 'authenticated')::text, true);
  select (public.create_organization('Studio L', 'studio-l-lf', '{graphic_designer}')).id into org;
  insert into public.lead_forms(org_id, slug, title, intro, thank_you) values (org, 'free-quote', 'Free logo quote', 'Tell us about you', 'Thanks! We will call.') returning id into frm;

  -- 1. not public until the business is live
  execute 'set local role anon'; perform set_config('request.jwt.claims', '{}', true);
  select count(*) into n from public.lead_form_public('studio-l-lf', 'free-quote'); if n <> 0 then raise exception 'FAIL form of a non-live business'; end if;
  execute 'reset role';
  perform set_config('tunnel.internal', 'on', true);
  update public.organizations set vendor_status = 'approved' where id = org;
  perform set_config('tunnel.internal', 'off', true);
  checks := checks + 1;

  -- 2. anonymous visitor submits with UTM; validation; honeypot; limit
  execute 'set local role anon'; perform set_config('request.jwt.claims', '{}', true);
  select count(*) into n from public.lead_form_public('studio-l-lf', 'free-quote'); if n <> 1 then raise exception 'FAIL live form'; end if;
  r := public.submit_lead_form(frm, 'Dana Cohen', '050-1234567', 'dana@example.com', 'Need a logo', '{"source":"Instagram","medium":"social","campaign":"winter"}', 'https://instagram.com', 'v1');
  if not (r->>'ok')::boolean or r->>'thank_you' <> 'Thanks! We will call.' then raise exception 'FAIL submit %', r; end if;
  r := public.submit_lead_form(frm, 'X', '050-1234567', null, null);
  if r->>'error' <> 'name' then raise exception 'FAIL name check'; end if;
  r := public.submit_lead_form(frm, 'Bad phone', 'abc', null, null);
  if r->>'error' <> 'phone' then raise exception 'FAIL phone check'; end if;
  r := public.submit_lead_form(frm, 'Bot Bot', '050-1234567', null, null, '{}', null, 'bot', 'http://spam');
  if not (r->>'ok')::boolean then raise exception 'FAIL honeypot pretends'; end if;
  for i in 1..4 loop r := public.submit_lead_form(frm, 'Repeat ' || i, '052-7654321', null, null, '{}', null, 'v2'); end loop;
  r := public.submit_lead_form(frm, 'Repeat 5', '052-7654321', null, null, '{}', null, 'v2');
  if not (r->>'ok')::boolean then raise exception 'FAIL fifth allowed'; end if;
  r := public.submit_lead_form(frm, 'Repeat 6', '052-7654321', null, null, '{}', null, 'v2');
  if r->>'error' <> 'limit' then raise exception 'FAIL limit %', r; end if;
  select count(*) into n from public.lead_submissions; if n <> 0 then raise exception 'FAIL anon reads submissions'; end if;
  checks := checks + 7;

  -- 3. the team sees leads, deals and sources; the bot left nothing
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_o, 'role', 'authenticated')::text, true);
  select count(*) into n from public.lead_submissions where org_id = org; if n <> 6 then raise exception 'FAIL submissions %', n; end if;
  if not exists (select 1 from public.contacts where org_id = org and name = 'Dana Cohen' and kind = 'lead' and 'utm:instagram' = any(tags)) then raise exception 'FAIL lead contact'; end if;
  if exists (select 1 from public.contacts where org_id = org and name = 'Bot Bot') then raise exception 'FAIL bot stored'; end if;
  update public.deals set stage = 'won', value = 300000 where org_id = org and title like '%Dana Cohen';
  if (select won from public.lead_conversions(org, current_date - 1, current_date + 1) where source = 'instagram') <> 1 then raise exception 'FAIL conversions'; end if;
  if (select rate from public.lead_conversions(org, current_date - 1, current_date + 1) where source = 'instagram') <> 100 then raise exception 'FAIL rate'; end if;
  if (public.marketing_cost_summary(org, current_date - 1, current_date + 1)->>'leads')::int <> 6 then raise exception 'FAIL cost summary'; end if;
  checks := checks + 6;

  -- 4. strangers and other workspaces see nothing and can't manage forms
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  select count(*) into n from public.lead_submissions; if n <> 0 then raise exception 'FAIL stranger submissions'; end if;
  select count(*) into n from public.lead_conversions(org, current_date - 1, current_date + 1); if n <> 0 then raise exception 'FAIL stranger conversions'; end if;
  begin insert into public.lead_forms(org_id, slug, title) values (org, 'x', 'Hijack'); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL stranger creates form'; end if;
  if public.marketing_cost_summary(org, current_date - 1, current_date + 1) is not null then raise exception 'FAIL stranger cost'; end if;
  checks := checks + 4;

  execute 'reset role';
  raise exception 'LEAD FORMS TESTS PASSED (% checks)', checks;
end $$;
