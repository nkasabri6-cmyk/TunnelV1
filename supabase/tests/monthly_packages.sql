-- Monthly packages (M47): package terms only on monthly packages and validated; accepting a package order opens the client
-- and a service plan for the months ordered at the monthly fee; the ad budget is never part of it. Always rolls back.
do $$
declare
  u_v uuid := gen_random_uuid(); u_b uuid := gen_random_uuid();
  org_v uuid; org_b uuid; off uuid; phys uuid; ord uuid; ok boolean; p record; checks int := 0;
  terms jsonb := '{"items":[{"label":"Posts","qty":12},{"label":"Reels","qty":4}],"min_months":3,"notice_days":30,"extras":"Shoot days are extra","ad_budget":"required","ad_budget_note":"Paid to Meta directly"}';
begin
  update public.feature_flags set enabled = true where key = 'auth.signup_open';
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_v, 'v-pk@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_b, 'b-pk@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select (public.create_organization('Social V', 'social-v-pk', '{social_manager}')).id into org_v;
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  select (public.create_organization('Shop B', 'shop-b-pk', '{customer}')).id into org_b;
  execute 'reset role';
  insert into public.offerings(org_id, category_id, kind, title, slug, config, status)
  values (org_v, (select id from public.categories where slug = 'page-management'), 'subscription', 'Social month', 'social-month',
          '{"pricing":{"mode":"fixed","unit":"piece","base_price":350000,"quantity":{"min":1,"max":12}}}', 'draft') returning id into off;
  insert into public.offerings(org_id, category_id, kind, title, slug, config, status)
  values (org_v, (select id from public.categories where slug = 'business-cards'), 'physical', 'Cards', 'cards-pk',
          '{"pricing":{"mode":"fixed","unit":"piece","base_price":100,"quantity":{"min":1,"max":10}}}', 'draft') returning id into phys;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);

  -- 1. terms validated, only on monthly packages
  update public.offerings set package_terms = terms where id = off;
  begin update public.offerings set package_terms = terms where id = phys; ok := false; exception when others then ok := sqlerrm like '%monthly packages%'; end;
  if not ok then raise exception 'FAIL terms on a physical product'; end if;
  begin update public.offerings set package_terms = '{"items":[{"label":"","qty":1}]}' where id = off; ok := false; exception when others then ok := sqlerrm like '%invalid package item%'; end;
  if not ok then raise exception 'FAIL empty item'; end if;
  begin update public.offerings set package_terms = jsonb_set(terms, '{ad_budget}', '"maybe"') where id = off; ok := false; exception when others then ok := sqlerrm like '%ad budget%'; end;
  if not ok then raise exception 'FAIL ad budget value'; end if;
  checks := checks + 3;

  -- 2. accepting a 3-month order creates the client and a 3-month plan at the monthly fee
  execute 'reset role';
  insert into public.orders(buyer_org_id, buyer_user_id, vendor_org_id, status, fulfillment, subtotal, vat_exempt, vat, total, commission_bps, commission, lead_days)
  values (org_b, u_b, org_v, 'pending_vendor', 'digital', 1050000, false, 189000, 1239000, 1000, 105000, 7) returning id into ord;
  insert into public.order_items(order_id, offering_id, category_id, title, selection, price, price_lines, lead_days)
  values (ord, off, (select category_id from public.offerings where id = off), 'Social month', '{"quantity":3}', 1050000, '[]', 7);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  perform public.transition_order(ord, 'accepted', null);
  select * into p from public.service_plans where order_id = ord;
  if p.id is null then raise exception 'FAIL plan created'; end if;
  if p.monthly_fee <> 350000 or jsonb_array_length(p.items) <> 2 or (p.items->0->>'qty')::numeric <> 12 then raise exception 'FAIL plan content'; end if;
  if p.ends_on <> (p.starts_on + interval '3 months' - interval '1 day')::date then raise exception 'FAIL plan months'; end if;
  if not exists (select 1 from public.contacts where id = p.contact_id and linked_org_id = org_b and source = 'marketplace') then raise exception 'FAIL client opened'; end if;
  if not exists (select 1 from public.contact_activities where contact_id = p.contact_id and body like 'package_started:%') then raise exception 'FAIL timeline'; end if;
  checks := checks + 5;
  execute 'reset role';
  raise exception 'MONTHLY PACKAGES TESTS PASSED (% checks)', checks;
end $$;
