-- =============================================================================
-- TUNNEL Demo Center — DEMO DATABASE ONLY. Never apply to production.
-- Realistic, linked test data created through the same RPCs, triggers and RLS rules as production
-- (each step runs "as" the demo user who would do it). demo.seed() rebuilds everything;
-- public.demo_reset() wipes tenant data and reseeds (users are kept).
-- Every organization is suffixed "-demo" and every person uses @demo.tunnel.test.
-- =============================================================================
create schema if not exists demo;
revoke all on schema demo from public, anon, authenticated;

create table if not exists demo.marker (id int primary key default 1 check (id = 1), seeded_at timestamptz, seed_runs int not null default 0);
insert into demo.marker(id) values (1) on conflict do nothing;

-- ---------------------------------------------------------------- helpers
create or replace function demo.uid(k text) returns uuid language sql stable as $$
  select id from public.profiles where email = replace(k, '_', '-') || '@demo.tunnel.test';
$$;
create or replace function demo.act(k text) returns uuid language plpgsql as $$
declare v uuid := demo.uid(k);
begin
  if v is null then raise exception 'demo user % missing — run 01_users.sql first', k; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated')::text, true);
  return v;
end $$;
create or replace function demo.cat(s text) returns uuid language sql stable as $$ select id from public.categories where slug = s $$;
create or replace function demo.org(s text) returns uuid language sql stable as $$ select id from public.organizations where slug = s $$;

create or replace function demo.vendor(owner text, p_name text, p_slug text, p_types text[], p_cats text[], p_entity text, p_tax text,
                                       p_tagline text, p_about text, p_areas text[]) returns uuid language plpgsql as $$
declare v_org uuid; v_app uuid;
begin
  perform demo.act(owner);
  v_org := (public.create_organization(p_name, p_slug, p_types::public.business_type[])).id;
  v_app := (public.submit_vendor_application(v_org, jsonb_build_object(
    'legal_entity', p_entity, 'legal_name', p_name, 'tax_id', p_tax, 'owner_name', (select full_name from public.profiles where id = demo.uid(owner)),
    'contact_email', replace(owner, '_', '-') || '@demo.tunnel.test', 'contact_phone', '0500000000',
    'business_types', to_jsonb(p_types), 'category_ids', (select jsonb_agg(demo.cat(c)) from unnest(p_cats) c),
    'service_areas', to_jsonb(p_areas), 'about', p_about, 'accept_terms', true))).id;
  perform demo.act('super_admin');
  perform public.review_vendor_application(v_app, 'approved', null);
  update public.vendor_pages set tagline = p_tagline, logo_path = '/demo-assets/' || p_slug || '/logo.svg',
         cover_path = '/demo-assets/' || p_slug || '/cover.svg' where org_id = v_org;
  return v_org;
end $$;

create or replace function demo.offer(owner text, p_org uuid, p_cat text, p_slug text, p_title text, p_summary text, p_cfg jsonb,
                                      p_lead int, p_ful jsonb, p_ship int default 0, p_kind text default 'custom') returns uuid language plpgsql as $$
declare v uuid;
begin
  insert into public.offerings(org_id, category_id, kind, slug, title, summary, config, lead_time_days, fulfillment, shipping_fee, created_by, status, cover_path)
  values (p_org, demo.cat(p_cat), p_kind::public.offering_kind, p_slug, p_title, p_summary, p_cfg, p_lead, p_ful, p_ship, demo.uid(owner), 'published',
          '/demo-assets/products/' || p_slug || '.svg')
  returning id into v;
  return v;
end $$;

create or replace function demo.member(p_org uuid, inviter text, who text, p_role text) returns void language plpgsql as $$
declare tok text;
begin
  perform demo.act(inviter);
  select token into tok from public.invite_member(p_org, replace(who, '_', '-') || '@demo.tunnel.test',
                                                  (select id from public.org_roles where org_id = p_org and key = p_role));
  perform demo.act(who);
  perform public.accept_invitation(tok);
end $$;

create or replace function demo.buy(buyer text, p_org uuid, p_offering uuid, p_sel jsonb, p_brief jsonb, p_ful text, p_addr jsonb, p_note text)
returns uuid language plpgsql as $$
declare ci uuid; v_user uuid := demo.act(buyer);
begin
  insert into public.cart_items(user_id, offering_id, selection, brief) values (v_user, p_offering, p_sel, p_brief) returning id into ci;
  return (public.place_order(p_org, array[ci], p_ful, p_addr, p_note))[1];
end $$;

create or replace function demo.move(who text, p_order uuid, p_steps text[], p_note text default null) returns void language plpgsql as $$
declare s text;
begin
  perform demo.act(who);
  foreach s in array p_steps loop perform public.transition_order(p_order, s::public.order_status, p_note); end loop;
end $$;

-- spreads an order's history over the last p_days days so timelines and dashboards look real
create or replace function demo.backdate(p_order uuid, p_days numeric) returns void language plpgsql as $$
declare v_start timestamptz := now() - make_interval(secs => p_days * 86400);
begin
  update public.orders set created_at = v_start where id = p_order;
  with e as (select id, row_number() over (order by id) - 1 n, count(*) over () c from public.order_events where order_id = p_order)
  update public.order_events oe set created_at = v_start + (now() - interval '20 minutes' - v_start) * (e.n::numeric / greatest(e.c - 1, 1))
    from e where oe.id = e.id;
end $$;

-- Demo DB only: portfolio images may also be the art shipped with the app (/demo-assets/...).
create or replace function public.portfolio_paths_ok()
returns trigger language plpgsql set search_path = public as $$
declare p text;
begin
  foreach p in array new.images loop
    if p !~ ('^' || new.org_id::text || '/[A-Za-z0-9._-]{1,120}$') and p !~ '^/demo-assets/[a-z0-9-]+/work-[0-9]+\.svg$' then
      raise exception 'image path must be inside the workspace folder';
    end if;
  end loop;
  return new;
end; $$;

-- a brief that satisfies a category's required fields (demo orders through the real checkout)
create or replace function demo.auto_brief(p_cat text, p_note text default null) returns jsonb language sql stable as $$
  select coalesce(jsonb_object_agg(fl->>'key', case fl->>'type'
      when 'number' then '2'::jsonb when 'date' then to_jsonb((current_date + 14)::text)
      when 'multiselect' then jsonb_build_array(fl->'choices'->0->>'value') when 'select' then to_jsonb(fl->'choices'->0->>'value')
      else to_jsonb(coalesce(p_note, 'פרטים בשיחה עם העסק')) end), '{}'::jsonb)
  from jsonb_array_elements(public.brief_for_category(demo.cat(p_cat))->'fields') fl where (fl->>'required')::boolean;
$$;

create or replace function demo.portfolio(owner text, p_slug text, titles text[], clients text[]) returns void language plpgsql as $$
declare i int;
begin
  for i in 1 .. cardinality(titles) loop
    insert into public.portfolio_items(org_id, title, client_name, year, images, published, sort, created_by)
    values (demo.org(p_slug), titles[i], clients[i], 2026 - (i % 2), array['/demo-assets/' || p_slug || '/work-' || i || '.svg'], true, i, demo.uid(owner));
  end loop;
end $$;

-- ---------------------------------------------------------------- wipe (tenant data only; users, categories, templates, global rules stay)
create or replace function demo.wipe() returns void language plpgsql as $$
begin
  if to_regclass('public.buyer_campaigns') is not null then
    execute 'delete from public.campaign_lines; delete from public.buyer_campaigns';
  end if;
  -- Super Admin tests may suspend demo people; every reset restores them
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'suspended_at') then
    perform set_config('tunnel.internal', 'on', true);
    execute 'update public.profiles set suspended_at = null, suspended_reason = null where suspended_at is not null and email like ''%@demo.tunnel.test''';
    perform set_config('tunnel.internal', 'off', true);
  end if;
  if to_regclass('public.deals') is not null then
    execute 'delete from public.portal_links; delete from public.plan_usage; delete from public.service_plans; delete from public.contracts; delete from public.deals; delete from public.contact_activities; delete from public.client_brands';
  end if;
  if to_regclass('public.bills') is not null then
    execute 'delete from public.payment_reminders; delete from public.doc_payments; delete from public.bills; delete from public.budgets; delete from public.recurring_items';
  end if;
  if to_regclass('public.jobs') is not null then
    execute 'delete from public.time_entries where job_id is not null; delete from public.job_resources; delete from public.job_crew; delete from public.jobs; delete from public.resources; delete from public.media_kits';
  end if;
  if to_regclass('public.content_reports') is not null then
    execute 'delete from public.content_reports';
  end if;
  if to_regclass('public.org_follows') is not null then
    execute 'delete from public.work_comments; delete from public.work_likes; delete from public.work_saves; delete from public.work_collections; delete from public.work_credits; delete from public.org_follows';
  end if;
  if to_regclass('public.social_posts') is not null then
    execute 'delete from public.social_metrics; delete from public.social_feedback; delete from public.social_posts; delete from public.social_accounts';
  end if;
  if to_regclass('public.store_packages') is not null then
    execute 'delete from public.store_views; delete from public.store_packages; delete from public.store_collections';
  end if;
  if to_regclass('public.payments') is not null then
    execute 'delete from public.settlement_entries; delete from public.refunds; delete from public.payments; delete from public.payouts';
  end if;
  if to_regclass('public.email_outbox') is not null then
    execute 'delete from public.email_events; delete from public.email_outbox; delete from public.notifications;
             delete from public.notification_preferences; delete from public.marketing_consents; delete from public.email_suppressions;
             delete from public.email_template_versions where source <> ''default''; update public.email_templates set enabled = true where not enabled;
             update public.email_settings set status = ''not_configured'', last_error = null, last_test_at = null, sending_enabled = false';
  end if;
  delete from public.reviews;
  delete from public.conversations;
  delete from public.support_tickets;
  delete from public.quote_requests;
  update public.projects set order_id = null where order_id is not null;
  update public.finance_entries set order_id = null where order_id is not null;
  delete from public.orders;
  delete from public.cart_items;
  if to_regclass('public.cart_reminders') is not null then execute 'delete from public.cart_reminders'; end if;
  delete from public.file_assets;
  delete from public.invitations;
  delete from public.vendor_applications;
  delete from public.early_access;
  delete from public.organizations;          -- cascades: roles, members, offerings, pages, CRM, projects, tasks, docs, finance, org-specific commission rules
  delete from public.audit_logs;
  update public.profiles set last_org_id = null;
end $$;

-- ---------------------------------------------------------------- seed
create or replace function demo.seed() returns jsonb language plpgsql as $$
declare
  print_org uuid; agency uuid; nour uuid; signs uuid; outdoor uuid; photo uuid; films uuid; social uuid; maya uuid; rami uuid;
  bakery uuid; dana uuid; dana_studio uuid;
  pixel uuid; gala uuid; webloom uuid; brandit uuid; words uuid;
  o_ads uuid; o_gads uuid; o_eventd uuid; o_booth uuid; o_lp uuid; o_site uuid; o_mugs uuid; o_bags uuid; o_shirts uuid; o_tpl uuid; o_copy uuid; o_trans uuid;
  ord10 uuid; ord11 uuid; ord12 uuid; ord13 uuid; bday date; rfq4 uuid; rfq5 uuid; q5 uuid; o_lpord uuid; wp uuid;
  o_cards uuid; o_flyers uuid; o_stickers uuid; o_posters uuid; o_logo uuid; o_brand uuid; o_meta uuid; o_campaign uuid; o_signs uuid; o_install uuid;
  o_bill uuid; o_prod uuid; o_event uuid; o_comm uuid; o_edit uuid; o_pages uuid; o_collab uuid; o_review uuid; o_ugc uuid;
  ord1 uuid; ord2 uuid; ord3 uuid; ord4 uuid; ord5 uuid; ord6 uuid; ord7 uuid; ord8 uuid; ord9 uuid;
  rfq1 uuid; rfq2 uuid; rfq3 uuid; q1 uuid; q2 uuid; rev uuid; conv uuid; tk uuid; app uuid;
  c_bakery uuid; c_shoes uuid; c_clinic uuid; c_lead1 uuid; c_lead2 uuid; c_lead3 uuid; c_print uuid;
  p1 uuid; p2 uuid; p3 uuid; pp uuid; ps uuid; d1 uuid; d2 uuid; d3 uuid; t uuid;
  addr jsonb := '{"city":"חיפה","street":"דרך הים 12","zip":"3303612","phone":"0500000000"}';
  ship jsonb := '{"pickup":true,"shipping":true,"digital":false}';
  digital jsonb := '{"pickup":false,"shipping":false,"digital":true}';
  onsite jsonb := '{"pickup":true,"shipping":false,"digital":false}';
  needed date := current_date + 21;
begin
  update public.feature_flags set enabled = true where key = 'marketplace.orders';   -- demo only: order requests (no payment anywhere)
  update public.feature_flags set enabled = false where key = 'auth.signup_open';    -- the demo is private; accounts come from 01_users.sql

  -- ======================= businesses (each applies and is approved by the Super Admin)
  print_org := demo.vendor('print_owner', 'דפוס אורלי', 'orly-print-demo', '{print_house}',
    '{business-cards,flyers,stickers-labels,posters,brochures-catalogs,menus}', 'company', '594821993',
    'דפוס דיגיטלי ואופסט, משלוח לכל הארץ', 'בית דפוס משפחתי בחיפה מאז 1998. כרטיסי ביקור, פליירים, מדבקות ותפריטים — עם הגהה לפני כל הדפסה.', '{חיפה והקריות,צפון,ארצי}');
  agency := demo.vendor('agency_owner', 'גל — משרד פרסום', 'gal-agency-demo', '{ad_agency,digital_marketing}',
    '{logo,branding,campaign-management,meta-ads,page-management}', 'company', '578657975',
    'קמפיינים, מיתוג ודיגיטל לעסקים בצפון', 'משרד פרסום בוטיק: אסטרטגיה, קריאייטיב, מדיה ממומנת וניהול סושיאל.', '{צפון,מרכז}');
  nour := demo.vendor('designer_owner', 'נור חטיב — עיצוב', 'nour-design-demo', '{graphic_designer}',
    '{logo,branding,packaging-design,print-design,social-templates}', 'exempt_dealer', '543231948',
    'لوغو وهوية بصرية بالعربية والعبرية', 'מעצבת גרפית עצמאית מנצרת. לוגו, שפה גרפית ואריזות — בעברית, ערבית ואנגלית.', '{נצרת,צפון,ארצי}');
  signs := demo.vendor('signage_owner', 'שלטי הצפון', 'north-signs-demo', '{signage}',
    '{signs,illuminated-signs,window-graphics,installation,vehicle-wraps}', 'company', '529170342',
    'שילוט חוץ ופנים כולל מדידה והתקנה', 'ייצור והתקנה של שלטי חזית, שלטים מוארים ומיתוג רכבים. צוות התקנה עם ציוד הרמה.', '{צפון,חיפה והקריות}');
  outdoor := demo.vendor('outdoor_owner', 'מדיה חוצות ישראל', 'outdoor-il-demo', '{outdoor_media}',
    '{billboards,digital-screens}', 'company', '521590109',
    'שלטי חוצות ומסכים דיגיטליים בצירים מרכזיים', 'מפעילה אתרי פרסום חוצות בכבישים 2, 4 ו-22 ומסכים דיגיטליים בערים.', '{ארצי}');
  photo := demo.vendor('photographer', 'עומר בן דוד צילום', 'omer-photo-demo', '{photographer}',
    '{product-photography,food-photography,event-photography}', 'exempt_dealer', '538528084',
    'צילומי מוצר ואוכל בסטודיו ובלוקיישן', 'צלם מוצר ואוכל עם סטודיו בקריות. מסירה תוך 5 ימי עבודה.', '{חיפה והקריות,צפון}');
  films := demo.vendor('video_owner', 'פריים הפקות', 'frame-films-demo', '{production_company}',
    '{commercials,video-editing,drone,motion-graphics}', 'company', '528807290',
    'סרטוני פרסומת מהתסריט ועד העריכה', 'חברת הפקה: פרסומות לרשתות, סרטי תדמית, רחפן ומושן.', '{ארצי}');
  social := demo.vendor('social_manager', 'לינוי סושיאל', 'linoy-social-demo', '{social_manager}',
    '{page-management,content-creation,reels}', 'exempt_dealer', '501759898',
    'ניהול עמודים לעסקים קטנים', 'ניהול אינסטגרם ופייסבוק לעסקים מקומיים: תכנון, צילום ריילס ופרסום.', '{מרכז,ארצי}');
  maya := demo.vendor('influencer', 'מאיה טל', 'maya-tal-demo', '{influencer}',
    '{collaborations,product-reviews}', 'exempt_dealer', '558948113',
    'לייפסטייל ואוכל · 85K עוקבים', 'יוצרת תוכן לייפסטייל ואוכל. שיתופי פעולה עם מותגים מקומיים.', '{ארצי}');
  rami := demo.vendor('content_creator', 'ראמי חדאד UGC', 'rami-ugc-demo', '{content_creator}',
    '{ugc,reels}', 'exempt_dealer', '508838737',
    'فيديوهات UGC قصيرة للعلامات التجارية', 'יוצר סרטוני UGC בעברית ובערבית למותגים ולחנויות אונליין.', '{ארצי}');

  pixel := demo.vendor('digital_owner', 'פיקסל — פרסום דיגיטלי', 'pixel-ads-demo', '{digital_marketing}',
    '{campaign-management,google-ads,meta-ads,remarketing}', 'company', '531732048',
    'קמפיינים בגוגל ובמטא שמביאים לקוחות', 'ניהול קמפיינים ממומנים לעסקים קטנים ובינוניים: הקמה, אופטימיזציה ודוח חודשי ברור. תקציב המדיה משולם ישירות לפלטפורמות.', '{ארצי}');
  gala := demo.vendor('events_owner', 'גאלה — עיצוב והפקת אירועים', 'gala-events-demo', '{events}',
    '{event-design,exhibitions-booths,launches-conferences,set-design}', 'company', '520123316',
    'تصميم وإنتاج فعاليات · במות, דוכנים והשקות', 'מעצבים ומפיקים אירועי השקה, כנסים ודוכני תערוכה — מהסקיצה ועד הפירוק.', '{צפון,חיפה והקריות,מרכז}');
  webloom := demo.vendor('web_owner', 'Webloom — בניית אתרים', 'webloom-demo', '{web_studio}',
    '{landing-pages,brand-websites,ecommerce,ux-ui}', 'company', '539101469',
    'דפי נחיתה ואתרי מותג מהירים', 'סטודיו לעיצוב ופיתוח אתרים: דפי נחיתה לקמפיינים, אתרי תדמית וחנויות אונליין. מסירה עם הדרכה.', '{ארצי}');
  brandit := demo.vendor('promo_owner', 'Brandit — מוצרי פרסום', 'brandit-promo-demo', '{promo_products}',
    '{mugs,branded-bags,branded-apparel,corporate-gifts,promo-items}', 'company', '538063058',
    'ספלים, תיקים ומתנות ממותגות', 'מוצרי פרסום ממותגים לעסקים ולאירועים: הדפסה, רקמה וחריטה, משלוח לכל הארץ.', '{ארצי}');
  words := demo.vendor('copy_owner', 'Wordsmith — קופירייטינג', 'wordsmith-demo', '{copywriting}',
    '{copywriting,marketing-writing,translation}', 'exempt_dealer', '513966838',
    'טקסטים שמוכרים — עברית, ערבית ואנגלית', 'קופירייטינג לאתרים, מודעות ודפי נחיתה, ותרגום שיווקי בין עברית, ערבית ואנגלית.', '{ארצי}');

  -- ======================= teams (invited and accepted, like real employees)
  perform demo.member(print_org, 'print_owner', 'print_pm', 'project_manager');
  perform demo.member(print_org, 'print_owner', 'print_sales', 'sales');
  perform demo.member(print_org, 'print_owner', 'print_designer', 'designer');
  perform demo.member(print_org, 'print_owner', 'print_production', 'production');
  perform demo.member(print_org, 'print_owner', 'print_finance', 'finance');
  perform demo.member(print_org, 'print_owner', 'print_support', 'support');
  perform demo.member(signs, 'signage_owner', 'signage_installer', 'installer');
  perform demo.member(agency, 'agency_owner', 'agency_employee', 'designer');
  perform demo.member(agency, 'agency_owner', 'agency_social', 'social_manager');
  perform demo.member(gala, 'events_owner', 'events_producer', 'installer');
  perform demo.member(webloom, 'web_owner', 'web_developer', 'designer');

  -- ======================= catalog
  perform demo.act('print_owner');
  o_cards := demo.offer('print_owner', print_org, 'business-cards', 'business-cards', 'כרטיסי ביקור פרימיום', 'נייר 350–400 גרם, למינציה מט או סופט-טאץ׳, הדפסה דו-צדדית',
    '{"pricing":{"mode":"configurable","unit":"piece","setup_fee":3000,"quantity":{"min":100,"max":5000,"step":100},
      "tiers":[{"min_qty":100,"unit_price":45},{"min_qty":500,"unit_price":28},{"min_qty":1000,"unit_price":20}]},
      "options":[{"key":"paper","type":"select","required":true,"label":{"he":"נייר","ar":"ورق","en":"Paper"},
         "choices":[{"value":"350g","label":{"he":"350 גרם","ar":"350 غ","en":"350gsm"}},{"value":"400g","label":{"he":"400 גרם פרימיום","ar":"400 غ فاخر","en":"400gsm premium"},"price":{"mode":"per_unit","amount":8}}]},
       {"key":"finish","type":"select","required":true,"label":{"he":"גימור","ar":"تشطيب","en":"Finish"},
         "choices":[{"value":"none","label":{"he":"ללא","ar":"بدون","en":"None"}},{"value":"matte","label":{"he":"למינציה מט","ar":"تغليف مطفي","en":"Matte lamination"},"price":{"mode":"per_unit","amount":6}},
                    {"value":"soft-touch","label":{"he":"סופט-טאץ׳","ar":"سوفت تاتش","en":"Soft-touch"},"price":{"mode":"per_unit","amount":12}}]},
       {"key":"sides","type":"select","required":true,"label":{"he":"צדדים","ar":"الوجه","en":"Sides"},
         "choices":[{"value":"single","label":{"he":"חד-צדדי","ar":"وجه واحد","en":"Single-sided"}},{"value":"double","label":{"he":"דו-צדדי","ar":"وجهان","en":"Double-sided"},"price":{"mode":"per_unit","amount":10}}]}]}',
    3, ship, 3500, 'physical');
  o_flyers := demo.offer('print_owner', print_org, 'flyers', 'flyers', 'פליירים A5 / A4', 'נייר כרומו 170 גרם, צבע מלא',
    '{"pricing":{"mode":"configurable","unit":"piece","quantity":{"min":500,"max":20000,"step":500},
      "tiers":[{"min_qty":500,"unit_price":18},{"min_qty":2000,"unit_price":11},{"min_qty":5000,"unit_price":7}]},
      "options":[{"key":"size","type":"select","required":true,"label":{"he":"גודל","ar":"المقاس","en":"Size"},
        "choices":[{"value":"a5","label":{"he":"A5","ar":"A5","en":"A5"}},{"value":"a4","label":{"he":"A4","ar":"A4","en":"A4"},"price":{"mode":"per_unit","amount":6}}]}]}',
    4, ship, 3500, 'physical');
  o_stickers := demo.offer('print_owner', print_org, 'stickers-labels', 'stickers', 'מדבקות בחיתוך', 'מדבקות ויניל עמידות למים, עגולות או בחיתוך צורני',
    '{"pricing":{"mode":"configurable","unit":"piece","quantity":{"min":100,"max":5000,"step":100},
      "tiers":[{"min_qty":100,"unit_price":60},{"min_qty":1000,"unit_price":30}]},
      "options":[{"key":"shape","type":"select","required":true,"label":{"he":"צורה","ar":"الشكل","en":"Shape"},
        "choices":[{"value":"round","label":{"he":"עגול","ar":"دائري","en":"Round"}},{"value":"die-cut","label":{"he":"חיתוך צורני","ar":"قص حسب الشكل","en":"Die-cut"},"price":{"mode":"fixed","amount":15000}}]}]}',
    3, ship, 2500, 'physical');
  o_posters := demo.offer('print_owner', print_org, 'posters', 'posters', 'פוסטרים 50×70', 'הדפסה על נייר מט 200 גרם',
    '{"pricing":{"mode":"fixed","unit":"piece","base_price":4500,"quantity":{"min":1,"max":200,"step":1}}}', 2, ship, 3500, 'physical');

  -- catalogue depth for the category filters (M62): menus, magnets and custom boxes built from the print templates
  perform demo.offer('print_owner', print_org, 'menus', 'menus', 'תפריטים למסעדות', 'A4 או מקופל, למינציה עמידה למים או PVC קשיח',
    '{"pricing": {"mode": "configurable", "unit": "piece", "setup_fee": 4000, "min_total": 15000, "tiers": [{"min_qty": 20, "unit_price": 1400}, {"min_qty": 100, "unit_price": 900}, {"min_qty": 500, "unit_price": 550}], "quantity": {"min": 20, "max": 5000, "step": 10, "presets": [20, 50, 100, 250]}}, "options": [{"key": "format", "type": "select", "required": true, "label": {"he": "פורמט", "ar": "الشكل", "en": "Format"}, "choices": [{"value": "a4_single", "label": {"he": "A4 דף בודד", "ar": "A4 ورقة واحدة", "en": "A4 single sheet"}}, {"value": "a4_folded", "label": {"he": "A4 מקופל (4 עמודים)", "ar": "A4 مطوي (4 صفحات)", "en": "A4 folded (4 pages)"}, "price": {"mode": "per_unit", "amount": 350}}, {"value": "a3_folded", "label": {"he": "A3 מקופל", "ar": "A3 مطوي", "en": "A3 folded"}, "price": {"mode": "per_unit", "amount": 700}}, {"value": "dl", "label": {"he": "DL צר (10×21)", "ar": "DL ضيق (10×21)", "en": "DL slim (10×21)"}, "price": {"mode": "per_unit", "amount": -300}}]}, {"key": "finish", "type": "select", "required": true, "label": {"he": "גימור", "ar": "التشطيب", "en": "Finish"}, "choices": [{"value": "paper", "label": {"he": "נייר 300 גרם", "ar": "ورق 300 غ", "en": "300gsm paper"}}, {"value": "laminated", "label": {"he": "למינציה עמידה למים", "ar": "تغليف مقاوم للماء", "en": "Waterproof lamination"}, "price": {"mode": "per_unit", "amount": 250}}, {"value": "pvc", "label": {"he": "PVC קשיח", "ar": "PVC صلب", "en": "Rigid PVC"}, "price": {"mode": "per_unit", "amount": 900}, "lead_days": 2}]}, {"key": "sides", "type": "select", "required": true, "label": {"he": "הדפסה", "ar": "الطباعة", "en": "Printing"}, "choices": [{"value": "single", "label": {"he": "צד אחד", "ar": "وجه واحد", "en": "Single-sided"}}, {"value": "double", "label": {"he": "דו-צדדי", "ar": "وجهان", "en": "Double-sided"}, "price": {"mode": "percent", "amount": 35}}]}, {"key": "rush", "type": "select", "required": false, "label": {"he": "זמן ייצור", "ar": "وقت الإنتاج", "en": "Turnaround"}, "choices": [{"value": "express", "label": {"he": "אקספרס", "ar": "سريع", "en": "Express"}, "price": {"mode": "percent", "amount": 30}, "lead_days": -2}]}, {"key": "design", "type": "boolean", "required": false, "label": {"he": "צריך גם עיצוב", "ar": "أحتاج تصميمًا أيضًا", "en": "I need design too"}, "price": {"mode": "fixed", "amount": 25000}, "lead_days": 3}], "rules": []}', 4, ship, 3500, 'physical');
  perform demo.offer('print_owner', print_org, 'magnets', 'magnets', 'מגנטים למקרר', 'בגודל כרטיס ביקור עד A5, אפשר בחיתוך לפי צורה',
    '{"pricing": {"mode": "configurable", "unit": "piece", "setup_fee": 3000, "min_total": 12000, "tiers": [{"min_qty": 100, "unit_price": 190}, {"min_qty": 500, "unit_price": 95}, {"min_qty": 2000, "unit_price": 55}], "quantity": {"min": 100, "max": 20000, "step": 100, "presets": [100, 250, 500, 1000]}}, "options": [{"key": "size", "type": "select", "required": true, "label": {"he": "גודל", "ar": "المقاس", "en": "Size"}, "choices": [{"value": "card", "label": {"he": "כרטיס ביקור 9×5", "ar": "بطاقة 9×5", "en": "Business card 9×5"}}, {"value": "a6", "label": {"he": "A6", "ar": "A6", "en": "A6"}, "price": {"mode": "per_unit", "amount": 80}}, {"value": "a5", "label": {"he": "A5", "ar": "A5", "en": "A5"}, "price": {"mode": "per_unit", "amount": 190}}]}, {"key": "thickness", "type": "select", "required": true, "label": {"he": "עובי", "ar": "السماكة", "en": "Thickness"}, "choices": [{"value": "0_4", "label": {"he": "0.4 מ״מ", "ar": "0.4 مم", "en": "0.4 mm"}}, {"value": "0_8", "label": {"he": "0.8 מ״מ (חזק)", "ar": "0.8 مم (قوي)", "en": "0.8 mm (strong)"}, "price": {"mode": "per_unit", "amount": 35}}]}, {"key": "shape", "type": "select", "required": true, "label": {"he": "צורה", "ar": "الشكل", "en": "Shape"}, "choices": [{"value": "rect", "label": {"he": "מלבן", "ar": "مستطيل", "en": "Rectangle"}}, {"value": "diecut", "label": {"he": "חיתוך בצורה", "ar": "قص حسب الشكل", "en": "Die-cut shape"}, "price": {"mode": "fixed", "amount": 12000}, "lead_days": 2}]}, {"key": "rush", "type": "select", "required": false, "label": {"he": "זמן ייצור", "ar": "وقت الإنتاج", "en": "Turnaround"}, "choices": [{"value": "express", "label": {"he": "אקספרס", "ar": "سريع", "en": "Express"}, "price": {"mode": "percent", "amount": 30}, "lead_days": -2}]}, {"key": "design", "type": "boolean", "required": false, "label": {"he": "צריך גם עיצוב", "ar": "أحتاج تصميمًا أيضًا", "en": "I need design too"}, "price": {"mode": "fixed", "amount": 25000}, "lead_days": 3}], "rules": []}', 4, ship, 2500, 'physical');
  perform demo.offer('print_owner', print_org, 'boxes', 'custom-boxes', 'קופסאות מודפסות לפי מידה', 'אורך, רוחב וגובה לבחירתכם — דופלקס, גלי או קשיח',
    '{"pricing": {"mode": "configurable", "unit": "piece", "base_price": 150, "setup_fee": 45000, "min_total": 120000, "tiers": [], "quantity": {"min": 100, "max": 50000, "step": 50, "presets": [100, 250, 500, 1000, 2500]}}, "options": [{"key": "length_cm", "type": "number", "required": true, "label": {"he": "אורך (ס״מ)", "ar": "الطول (سم)", "en": "Length (cm)"}, "min": 5, "max": 60, "step": 1, "price": {"mode": "per_unit_per_value", "amount": 9}}, {"key": "width_cm", "type": "number", "required": true, "label": {"he": "רוחב (ס״מ)", "ar": "العرض (سم)", "en": "Width (cm)"}, "min": 5, "max": 60, "step": 1, "price": {"mode": "per_unit_per_value", "amount": 9}}, {"key": "height_cm", "type": "number", "required": true, "label": {"he": "גובה (ס״מ)", "ar": "الارتفاع (سم)", "en": "Height (cm)"}, "min": 2, "max": 40, "step": 1, "price": {"mode": "per_unit_per_value", "amount": 7}}, {"key": "material", "type": "select", "required": true, "label": {"he": "חומר", "ar": "المادة", "en": "Material"}, "choices": [{"value": "duplex", "label": {"he": "קרטון דופלקס", "ar": "كرتون دوبلكس", "en": "Duplex board"}}, {"value": "corrugated", "label": {"he": "קרטון גלי", "ar": "كرتون مموج", "en": "Corrugated"}, "price": {"mode": "per_unit", "amount": 120}}, {"value": "rigid", "label": {"he": "קשיח (יוקרה)", "ar": "صلب (فاخر)", "en": "Rigid (premium)"}, "price": {"mode": "per_unit", "amount": 900}, "lead_days": 7}]}, {"key": "print", "type": "select", "required": true, "label": {"he": "הדפסה", "ar": "الطباعة", "en": "Print"}, "choices": [{"value": "outside", "label": {"he": "מבחוץ", "ar": "من الخارج", "en": "Outside"}}, {"value": "both", "label": {"he": "מבחוץ ומבפנים", "ar": "من الخارج والداخل", "en": "Outside and inside"}, "price": {"mode": "per_unit", "amount": 140}}]}, {"key": "window", "type": "boolean", "required": false, "label": {"he": "חלון שקוף", "ar": "نافذة شفافة", "en": "Clear window"}, "price": {"mode": "per_unit", "amount": 60}}, {"key": "sample", "type": "boolean", "required": false, "label": {"he": "דוגמה פיזית לפני ייצור", "ar": "عينة قبل الإنتاج", "en": "Physical sample before production"}, "price": {"mode": "fixed", "amount": 25000}, "lead_days": 4}, {"key": "design", "type": "boolean", "required": false, "label": {"he": "צריך גם עיצוב", "ar": "أحتاج تصميمًا أيضًا", "en": "I need design too"}, "price": {"mode": "fixed", "amount": 25000}, "lead_days": 3}], "rules": [{"when": {"material": "rigid"}, "forbid": {"window": [true]}}]}', 12, ship, 6000, 'physical');

  -- box priced by the unfolded board area (8.4) and booklets priced by a formula over pages (8.25)
  perform demo.offer('print_owner', print_org, 'custom-packaging', 'mailer-boxes', 'קרטוני משלוח לפי מידה', 'רוחב, גובה ועומק לבחירתכם; המחיר לפי שטח הקרטון הפרוש',
    '{"pricing":{"mode":"configurable","unit":"box","setup_fee":25000,"min_total":60000,"tiers":[{"min_qty":1,"unit_price":900},{"min_qty":50,"unit_price":700},{"min_qty":200,"unit_price":550}],
      "quantity":{"min":100,"max":10000,"step":50,"presets":[100,250,500,1000]},"dimensions":{"min_w":10,"max_w":60,"min_h":10,"max_h":60,"min_d":3,"max_d":40}},
      "options":[{"key":"print","type":"select","required":true,"label":{"he":"הדפסה","ar":"الطباعة","en":"Print"},
        "choices":[{"value":"none","label":{"he":"ללא","ar":"بدون","en":"None"}},{"value":"logo","label":{"he":"לוגו בצבע אחד","ar":"شعار بلون واحد","en":"One-colour logo"},"price":{"mode":"per_unit","amount":60}}]}]}',
    8, ship, 6000, 'physical');
  perform demo.offer('print_owner', print_org, 'brochures-catalogs', 'booklets-a5', 'חוברות A5 לפי מספר עמודים', 'מחיר לפי עמודים וכמות, עם מינימום הזמנה; כריכה למינציה לבחירה',
    '{"pricing":{"mode":"configurable","unit":"piece","formula":"max(qty * (40 + pages * 9), 45000) + qty * 25 * cover","quantity":{"min":50,"max":5000,"step":50,"presets":[50,100,250,500]}},
      "options":[{"key":"pages","type":"number","required":true,"label":{"he":"מספר עמודים","ar":"عدد الصفحات","en":"Pages"},"min":8,"max":64,"step":4},
        {"key":"cover","type":"boolean","required":false,"label":{"he":"למינציה לכריכה","ar":"تغليف للغلاف","en":"Laminated cover"}}]}',
    5, ship, 4000, 'physical');

  perform demo.act('designer_owner');
  o_logo := demo.offer('designer_owner', nour, 'logo', 'logo', 'עיצוב לוגו', '3 סקיצות, 2 סבבי תיקונים, קבצים פתוחים',
    '{"pricing":{"mode":"fixed","unit":"piece","base_price":180000,"quantity":{"min":1,"max":1}},
      "options":[{"key":"package","type":"select","required":true,"label":{"he":"חבילה","ar":"الباقة","en":"Package"},
        "choices":[{"value":"basic","label":{"he":"לוגו","ar":"شعار","en":"Logo"}},{"value":"identity","label":{"he":"לוגו + שפה גרפית","ar":"شعار + هوية","en":"Logo + identity"},"price":{"mode":"fixed","amount":120000}}]}]}',
    10, digital);
  o_brand := demo.offer('designer_owner', nour, 'packaging-design', 'packaging', 'עיצוב אריזה', 'הצעת מחיר לפי מספר המוצרים',
    '{"pricing":{"mode":"quote","quantity":{"min":1,"max":50}}}', 14, digital);
  -- a digital product: the files are attached by the studio and released to the buyer with the order (7.3)
  o_tpl := demo.offer('designer_owner', nour, 'social-templates', 'insta-templates', 'ערכת תבניות לאינסטגרם', '30 תבניות פוסט וסטורי ל-Canva בעברית ובערבית, קובץ להורדה',
    '{"pricing":{"mode":"fixed","unit":"piece","base_price":14900,"quantity":{"min":1,"max":1}}}', 1, digital, 0, 'digital');

  perform demo.act('agency_owner');
  o_meta := demo.offer('agency_owner', agency, 'meta-ads', 'meta-ads', 'ניהול קמפיין ממומן במטא — חודש', 'הקמה, קריאייטיב, אופטימיזציה ודוח חודשי (תקציב המדיה בנפרד)',
    '{"pricing":{"mode":"fixed","unit":"piece","base_price":250000,"quantity":{"min":1,"max":12}}}', 5, digital, 0, 'service');
  o_campaign := demo.offer('agency_owner', agency, 'campaign-management', 'campaign', 'קמפיין 360°', 'אסטרטגיה, קריאייטיב ומדיה — הצעת מחיר אישית',
    '{"pricing":{"mode":"quote","quantity":{"min":1,"max":1}}}', 21, digital, 0, 'service');

  perform demo.act('signage_owner');
  o_signs := demo.offer('signage_owner', signs, 'signs', 'front-sign', 'שלט חזית לפי מידה', 'מחיר למ״ר, כולל עיצוב בסיסי. התקנה בנפרד',
    '{"pricing":{"mode":"configurable","unit":"sqm","quantity":{"min":1,"max":5},"dimensions":{"min_w":30,"max_w":600,"min_h":20,"max_h":300},
      "tiers":[{"min_qty":1,"unit_price":65000}]},
      "options":[{"key":"material","type":"select","required":true,"label":{"he":"חומר","ar":"المادة","en":"Material"},
        "choices":[{"value":"pvc","label":{"he":"PVC","ar":"PVC","en":"PVC"}},{"value":"aluminum","label":{"he":"אלומיניום מרוכב","ar":"ألومنيوم مركّب","en":"Aluminium composite"},"price":{"mode":"per_unit","amount":20000}}]}]}',
    10, onsite, 0, 'physical');
  o_install := demo.offer('signage_owner', signs, 'installation', 'installation', 'התקנת שלט', 'צוות התקנה עם סל הרמה, עד 6 מטר',
    '{"pricing":{"mode":"fixed","unit":"piece","base_price":45000,"quantity":{"min":1,"max":10}}}', 5, onsite, 0, 'service');

  perform demo.act('outdoor_owner');
  o_bill := demo.offer('outdoor_owner', outdoor, 'billboards', 'road-22', 'שלט חוצות כביש 22 — שבועיים', 'שלט 12×4 מ׳ בכניסה לחיפה, כ-90 אלף רכבים ביום. כולל הדפסה והתקנה',
    '{"pricing":{"mode":"fixed","unit":"piece","base_price":1200000,"quantity":{"min":1,"max":12}}}', 7, onsite, 0, 'service');

  perform demo.act('photographer');
  o_prod := demo.offer('photographer', photo, 'product-photography', 'product', 'צילומי מוצר', 'מחיר לתמונה ערוכה, רקע לבן או צבעוני',
    '{"pricing":{"mode":"configurable","unit":"piece","quantity":{"min":10,"max":200,"step":5},"tiers":[{"min_qty":10,"unit_price":9000},{"min_qty":30,"unit_price":7000}]}}',
    5, digital, 0, 'service');
  o_event := demo.offer('photographer', photo, 'event-photography', 'events', 'צילום אירוע עסקי', 'עד 4 שעות, 150 תמונות ערוכות',
    '{"pricing":{"mode":"fixed","unit":"piece","base_price":250000,"quantity":{"min":1,"max":1}}}', 7, digital, 0, 'service');

  perform demo.act('video_owner');
  o_comm := demo.offer('video_owner', films, 'commercials', 'commercial', 'סרטון פרסומת', 'הפקה מלאה — הצעת מחיר לפי תסריט',
    '{"pricing":{"mode":"quote","quantity":{"min":1,"max":5}}}', 21, digital, 0, 'service');
  o_edit := demo.offer('video_owner', films, 'video-editing', 'editing', 'עריכת וידאו לרשתות', 'עד 60 שניות, כתוביות ומוזיקה',
    '{"pricing":{"mode":"fixed","unit":"piece","base_price":120000,"quantity":{"min":1,"max":20}}}', 4, digital, 0, 'service');

  perform demo.act('social_manager');
  o_pages := demo.offer('social_manager', social, 'page-management', 'monthly', 'ניהול אינסטגרם ופייסבוק — חודש', '12 פוסטים, 4 ריילס, סטוריז שבועיים',
    '{"pricing":{"mode":"fixed","unit":"piece","base_price":350000,"quantity":{"min":1,"max":12}}}', 7, digital, 0, 'subscription');

  perform demo.act('influencer');
  o_collab := demo.offer('influencer', maya, 'collaborations', 'collab', 'שיתוף פעולה: ריל + 3 סטוריז', 'כולל אישור תוכן לפני פרסום',
    '{"pricing":{"mode":"fixed","unit":"piece","base_price":300000,"quantity":{"min":1,"max":3}}}', 10, digital, 0, 'service');
  o_review := demo.offer('influencer', maya, 'product-reviews', 'review', 'ביקורת מוצר בסטוריז', 'חוויית שימוש אמיתית, 3–5 סטוריז',
    '{"pricing":{"mode":"fixed","unit":"piece","base_price":150000,"quantity":{"min":1,"max":3}}}', 7, digital, 0, 'service');

  perform demo.act('content_creator');
  o_ugc := demo.offer('content_creator', rami, 'ugc', 'ugc', 'סרטוני UGC', 'סרטון 15–30 שניות, צילום בטלפון, עברית או ערבית',
    '{"pricing":{"mode":"configurable","unit":"piece","base_price":85000,"quantity":{"min":1,"max":20}},
      "options":[{"key":"usage","type":"select","required":true,"label":{"he":"זכויות שימוש","ar":"حقوق الاستخدام","en":"Usage rights"},
        "choices":[{"value":"organic","label":{"he":"אורגני","ar":"عضوي","en":"Organic"}},{"value":"ads","label":{"he":"כולל ממומן","ar":"يشمل الممول","en":"Incl. paid ads"},"price":{"mode":"fixed","amount":40000}}]}]}',
    7, digital, 0, 'service');

  perform demo.act('digital_owner');
  o_ads := demo.offer('digital_owner', pixel, 'campaign-management', 'ads-management', 'ניהול קמפיינים בגוגל ובמטא — חודש', 'הקמה, אופטימיזציה שבועית ודוח חודשי. תקציב המדיה לא כלול ומשולם ישירות לפלטפורמות',
    '{"pricing":{"mode":"fixed","unit":"piece","base_price":280000,"quantity":{"min":1,"max":12}}}', 5, digital, 0, 'subscription');
  o_gads := demo.offer('digital_owner', pixel, 'google-ads', 'google-ads', 'הקמת קמפיין חיפוש בגוגל', 'מחקר מילות מפתח, 3 קבוצות מודעות, מעקב המרות',
    '{"pricing":{"mode":"fixed","unit":"piece","base_price":180000,"quantity":{"min":1,"max":1}}}', 7, digital, 0, 'service');

  perform demo.act('events_owner');
  o_eventd := demo.offer('events_owner', gala, 'event-design', 'event-design', 'עיצוב והפקת אירוע השקה', 'קונספט, במה, תאורה ומיתוג המקום — הצעת מחיר לפי היקף',
    '{"pricing":{"mode":"quote","quantity":{"min":1,"max":1}}}', 21, onsite, 0, 'service');
  o_booth := demo.offer('events_owner', gala, 'exhibitions-booths', 'booth', 'דוכן תערוכה 3×3 מ׳', 'עיצוב, ייצור, הקמה ופירוק. כולל תאורה ודלפק',
    '{"pricing":{"mode":"fixed","unit":"piece","base_price":950000,"quantity":{"min":1,"max":3}}}', 14, onsite, 0, 'service');

  perform demo.act('web_owner');
  o_lp := demo.offer('web_owner', webloom, 'landing-pages', 'landing-page', 'דף נחיתה לקמפיין', 'עיצוב ופיתוח, טופס לידים, מותאם לטלפון, חיבור לאנליטיקס',
    '{"pricing":{"mode":"configurable","unit":"piece","base_price":450000,"quantity":{"min":1,"max":1}},
      "options":[{"key":"languages","type":"select","required":true,"label":{"he":"שפות","ar":"اللغات","en":"Languages"},
        "choices":[{"value":"one","label":{"he":"שפה אחת","ar":"لغة واحدة","en":"One language"}},{"value":"three","label":{"he":"עברית, ערבית ואנגלית","ar":"عبرية وعربية وإنجليزية","en":"Hebrew, Arabic and English"},"price":{"mode":"fixed","amount":150000}}]}]}',
    14, digital, 0, 'service');
  o_site := demo.offer('web_owner', webloom, 'brand-websites', 'brand-site', 'אתר תדמית לעסק', 'עד 6 עמודים, מערכת לניהול תוכן והדרכה — הצעת מחיר לפי היקף',
    '{"pricing":{"mode":"quote","quantity":{"min":1,"max":1}}}', 30, digital, 0, 'service');

  perform demo.act('promo_owner');
  o_mugs := demo.offer('promo_owner', brandit, 'mugs', 'branded-mugs', 'ספלים ממותגים', 'ספל קרמיקה לבן 330 מ״ל, הדפסת לוגו בצבע מלא',
    '{"pricing":{"mode":"configurable","unit":"piece","setup_fee":15000,"quantity":{"min":50,"max":2000,"step":50},"tiers":[{"min_qty":50,"unit_price":2400},{"min_qty":200,"unit_price":1800},{"min_qty":500,"unit_price":1400}]},
      "options":[{"key":"sides","type":"select","required":true,"label":{"he":"הדפסה","ar":"الطباعة","en":"Print"},
        "choices":[{"value":"one","label":{"he":"צד אחד","ar":"جهة واحدة","en":"One side"}},{"value":"two","label":{"he":"שני צדדים","ar":"جهتان","en":"Both sides"},"price":{"mode":"per_unit","amount":300}}]}]}',
    10, ship, 3500, 'physical');
  o_bags := demo.offer('promo_owner', brandit, 'branded-bags', 'branded-bags', 'תיקי בד ממותגים', 'כותנה טבעית 38×42 ס״מ, הדפסת משי בצבע אחד',
    '{"pricing":{"mode":"configurable","unit":"piece","setup_fee":20000,"quantity":{"min":100,"max":5000,"step":50},"tiers":[{"min_qty":100,"unit_price":1500},{"min_qty":500,"unit_price":1100}]}}',
    12, ship, 3500, 'physical');
  -- stock per size and colour (7.9, 7.12); XL in black is sold out
  o_shirts := demo.offer('promo_owner', brandit, 'branded-apparel', 'branded-shirts', 'חולצות טי ממותגות', 'כותנה 180 גרם, הדפסת לוגו על החזה; מלאי לפי מידה וצבע',
    '{"pricing":{"mode":"configurable","unit":"piece","setup_fee":10000,"quantity":{"min":10,"max":500,"step":10},"tiers":[{"min_qty":10,"unit_price":3900},{"min_qty":100,"unit_price":3200}]},
      "options":[{"key":"size","type":"select","required":true,"label":{"he":"מידה","ar":"المقاس","en":"Size"},
        "choices":[{"value":"m","label":{"he":"M","ar":"M","en":"M"}},{"value":"l","label":{"he":"L","ar":"L","en":"L"}},{"value":"xl","label":{"he":"XL","ar":"XL","en":"XL"}}]},
        {"key":"color","type":"select","required":true,"label":{"he":"צבע","ar":"اللون","en":"Colour"},
        "choices":[{"value":"white","label":{"he":"לבן","ar":"أبيض","en":"White"}},{"value":"black","label":{"he":"שחור","ar":"أسود","en":"Black"}}]}]}',
    7, ship, 3500, 'physical');
  insert into public.offering_variants(offering_id, options, sku, stock) values
    (o_shirts, '{"size":"m","color":"white"}', 'TS-M-WH', 300), (o_shirts, '{"size":"l","color":"white"}', 'TS-L-WH', 250),
    (o_shirts, '{"size":"xl","color":"white"}', 'TS-XL-WH', 120), (o_shirts, '{"size":"m","color":"black"}', 'TS-M-BK', 200),
    (o_shirts, '{"size":"l","color":"black"}', 'TS-L-BK', 40), (o_shirts, '{"size":"xl","color":"black"}', 'TS-XL-BK', 0);
  update public.offerings set stock = 2000 where id = o_mugs;

  perform demo.act('copy_owner');
  o_copy := demo.offer('copy_owner', words, 'copywriting', 'copy-pack', 'טקסטים לאתר — חבילה', 'דף בית, אודות ו-3 עמודי שירות. שני סבבי תיקונים',
    '{"pricing":{"mode":"fixed","unit":"piece","base_price":120000,"quantity":{"min":1,"max":1}}}', 7, digital, 0, 'service');
  o_trans := demo.offer('copy_owner', words, 'translation', 'translation', 'תרגום שיווקי', 'עברית ↔ ערבית ↔ אנגלית, מחיר למילה',
    '{"pricing":{"mode":"configurable","unit":"piece","quantity":{"min":200,"max":20000,"step":100},"tiers":[{"min_qty":200,"unit_price":45},{"min_qty":2000,"unit_price":38}]}}',
    5, digital, 0, 'service');

  -- ======================= portfolios (demo art shipped with the app)
  perform demo.portfolio('print_owner', 'orly-print-demo', array['כרטיסי ביקור עם הטבעה','תפריט מקופל לבית קפה','מדבקות לחנות אונליין','פלייר לפתיחת סניף'], array['מאפיית השקד','קפה הנמל','חנות מדבקות','רשת צעד']);
  perform demo.portfolio('agency_owner', 'gal-agency-demo', array['קמפיין חורף — רשת צעד','שלט חוצות לקמפיין השקה','סדרת פוסטים לסושיאל'], array['רשת צעד','רשת צעד','מרפאת שיניים']);
  perform demo.portfolio('designer_owner', 'nour-design-demo', array['מיתוג למאפייה משפחתית','אריזת עוגיות','כרטיסי ביקור לסטודיו'], array['מאפיית השקד','מאפיית השקד','סטודיו פילאטיס']);
  perform demo.portfolio('signage_owner', 'north-signs-demo', array['שלט חזית למספרה','שלט מואר לבית קפה','מיתוג רכב לחברת הובלות'], array['מספרת לב','קפה הנמל','הובלות הצפון']);
  perform demo.portfolio('outdoor_owner', 'outdoor-il-demo', array['קמפיין כביש 22','שלט כניסה לחיפה'], array['רשת צעד','עיריית חיפה']);
  perform demo.portfolio('photographer', 'omer-photo-demo', array['צילומי מוצר לקוסמטיקה','צילומי אוכל למסעדה','צילום כנס עסקי'], array['מותג טבע','מסעדת הנמל','כנס צפון']);
  perform demo.portfolio('video_owner', 'frame-films-demo', array['פרסומת לרשת כושר','סרטון תדמית לסטארטאפ'], array['פיט ג׳ים','סטארטאפ צפון']);
  perform demo.portfolio('social_manager', 'linoy-social-demo', array['ניהול אינסטגרם למספרה','קמפיין חג לחנות פרחים'], array['מספרת לב','פרחי הגליל']);
  perform demo.portfolio('influencer', 'maya-tal-demo', array['שיתוף פעולה עם מאפייה','סדרת סטוריז למותג קפה'], array['מאפיית השקד','קפה הנמל']);
  perform demo.portfolio('content_creator', 'rami-ugc-demo', array['UGC לאפליקציית משלוחים','3 סרטונים לחנות בגדים'], array['שליח בקליק','בוטיק נצרת']);

  perform demo.portfolio('digital_owner', 'pixel-ads-demo', array['קמפיין לידים לקליניקה — עלות ליד ירדה ב-40%','קמפיין חיפוש לחנות רהיטים'], array['מרפאת שיניים','רהיטי הצפון']);
  perform demo.portfolio('events_owner', 'gala-events-demo', array['השקת מותג קפה','דוכן בתערוכת מזון'], array['קפה הנמל','מאפיית השקד']);
  perform demo.portfolio('web_owner', 'webloom-demo', array['אתר תדמית למשרד אדריכלים','דף נחיתה לקמפיין חורף'], array['סטודיו קו','רשת צעד']);
  perform demo.portfolio('promo_owner', 'brandit-promo-demo', array['ספלים ממותגים לכנס','תיקי בד לחנות טבע'], array['כנס צפון','מותג טבע']);
  perform demo.portfolio('copy_owner', 'wordsmith-demo', array['טקסטים לאתר מספרה','תרגום קמפיין לערבית'], array['מספרת לב','רשת צעד']);

  -- ======================= customers
  perform demo.act('business_customer');
  bakery := (public.create_organization('מאפיית השקד', 'almond-bakery-demo', '{customer}')).id;
  perform demo.act('customer');
  dana := (public.create_organization('דנה לוי', 'dana-levi-demo', '{customer}')).id;
  -- Dana also runs a small studio that applied to sell — waiting for the Super Admin
  dana_studio := (public.create_organization('דנה — איור ועיצוב', 'dana-studio-demo', '{graphic_designer}')).id;
  perform public.submit_vendor_application(dana_studio, jsonb_build_object('legal_entity', 'exempt_dealer', 'legal_name', 'דנה לוי', 'tax_id', '524704558',
    'owner_name', 'דנה לוי', 'contact_email', 'customer@demo.tunnel.test', 'contact_phone', '0500000000',
    'business_types', '["graphic_designer"]'::jsonb, 'category_ids', jsonb_build_array(demo.cat('illustration'), demo.cat('logo')),
    'portfolio_urls', '["https://www.behance.net/"]'::jsonb,
    'about', 'מאיירת ומעצבת. איורים לספרי ילדים, אריזות ולוגואים.', 'accept_terms', true));
  update public.profiles set last_org_id = dana where id = demo.uid('customer');

  -- ======================= orders through the real state machine
  -- 1. Business cards: the whole path — customer → print house → designer proof → production → shipped → completed → review
  ord1 := demo.buy('business_customer', bakery, o_cards, '{"quantity":500,"options":{"paper":"400g","finish":"soft-touch","sides":"double"}}',
    '{"has_design":"yes","notes":"לוגו בצד אחד, פרטי קשר בצד השני. לשמור על הזהב בלוגו."}', 'shipping', addr, 'בבקשה לשלוח הגהה לפני הדפסה');
  perform demo.move('print_sales', ord1, '{accepted}');
  perform demo.act('print_designer');
  perform public.add_order_note(ord1, 'הגהה נשלחה ללקוח — הוגדלו השוליים ב-3 מ״מ לחיתוך');
  perform demo.act('business_customer');
  perform public.add_order_note(ord1, 'ההגהה מאושרת, אפשר להדפיס');
  perform demo.move('print_owner', ord1, '{in_production,ready}');
  perform demo.move('print_sales', ord1, '{shipped,delivered}');
  perform demo.move('business_customer', ord1, '{completed}');
  perform demo.act('business_customer');
  rev := public.leave_review(ord1, 5, 'איכות הדפסה מעולה, הסופט-טאץ׳ מרגיש יוקרתי. ההגהה חסכה לנו טעות.');
  perform demo.act('print_owner');
  perform public.reply_review(rev, 'תודה רבה! שמחים שהכרטיסים יצאו בדיוק כמו שרציתם.');
  perform demo.backdate(ord1, 12);

  -- 2. Flyers in production (linked to a print project with tasks)
  ord2 := demo.buy('business_customer', bakery, o_flyers, '{"quantity":2000,"options":{"size":"a5"}}',
    '{"has_design":"need","notes":"פלייר לפתיחת הסניף החדש — תמונות של חלות ועוגות"}', 'shipping', addr, null);
  perform demo.move('print_sales', ord2, '{accepted}');
  perform demo.move('print_owner', ord2, '{in_production}');
  perform demo.backdate(ord2, 3);

  -- 3. Stickers waiting for the print house to accept (try it as the sales manager)
  ord3 := demo.buy('customer', dana, o_stickers, '{"quantity":300,"options":{"shape":"die-cut"}}',
    '{"has_design":"yes","notes":"מדבקות לחנות האינטרנט — 5 ס״מ"}', 'pickup', null, null);
  perform demo.backdate(ord3, 0.3);

  -- 4. Declined order (with the reason the customer sees)
  ord4 := demo.buy('customer', dana, o_flyers, '{"quantity":500,"options":{"size":"a4"}}', '{"has_design":"yes"}', 'pickup', null, null);
  perform demo.move('print_sales', ord4, '{declined}', 'הקובץ שצורף ברזולוציה נמוכה מדי — נשמח לקבל PDF באיכות דפוס ולפתוח הזמנה חדשה');
  perform demo.backdate(ord4, 9);

  -- 5. Product photos delivered, waiting for the customer to confirm
  ord5 := demo.buy('business_customer', bakery, o_prod, '{"quantity":20}',
    '{"products_count":8,"images_count":20,"background":"white","outputs":["web","social"]}', 'digital', null, null);
  perform demo.move('photographer', ord5, '{accepted,in_production,ready,delivered}');
  perform demo.backdate(ord5, 6);

  -- 6. Front sign accepted; a field measurement is scheduled
  ord6 := demo.buy('business_customer', bakery, o_signs, '{"quantity":1,"width":240,"height":80,"options":{"material":"aluminum"}}',
    '{"measured":"visit","site_address":"דרך הים 12, חיפה","permit":"unknown","notes":"שלט מעל הוויטרינה"}', 'pickup', null, null);
  perform demo.move('signage_owner', ord6, '{accepted}');
  perform demo.backdate(ord6, 2);

  -- 7. B2B: the agency orders posters for a client campaign — ready for pickup
  ord7 := demo.buy('agency_owner', agency, o_posters, '{"quantity":40}', '{"has_design":"yes","notes":"פוסטרים לקמפיין רשת צעד"}', 'pickup', null, null);
  perform demo.move('print_sales', ord7, '{accepted}');
  perform demo.move('print_owner', ord7, '{in_production,ready}');
  perform demo.backdate(ord7, 4);

  -- 8. UGC videos completed with a 4-star review
  ord8 := demo.buy('customer', dana, o_ugc, '{"quantity":3,"options":{"usage":"organic"}}',
    '{"goal":"השקת קולקציית מדבקות","product":"מדבקות מאוירות","platforms":["instagram","tiktok"],"deliverables_wanted":"3 סרטונים אנכיים של 20 שניות","usage":"90d"}',
    'digital', null, null);
  perform demo.move('content_creator', ord8, '{accepted,in_production,ready,delivered}');
  perform demo.move('customer', ord8, '{completed}');
  perform demo.act('customer');
  perform public.leave_review(ord8, 4, 'סרטונים טבעיים ומצחיקים. היה עיכוב של יום אבל התוצאה שווה.');
  perform demo.backdate(ord8, 20);

  -- 9. Monthly social management, in production
  ord9 := demo.buy('business_customer', bakery, o_pages, '{"quantity":1}',
    '{"pages":2,"platforms":["instagram","facebook"],"posts":12,"reels":4,"goal":"יותר הזמנות לעוגות אירועים","language":["he","ar"]}', 'digital', null, null);
  perform demo.move('social_manager', ord9, '{accepted,in_production}');
  perform demo.backdate(ord9, 8);

  -- ======================= quote requests
  -- logo redesign: two businesses quote, the customer accepts the designer → becomes an order
  perform demo.act('business_customer');
  rfq1 := public.create_quote_request(bakery, demo.cat('logo'), null, null, 'מיתוג מחדש למאפייה',
    '{"business_name":"מאפיית השקד","industry":"מאפייה ובית קפה","goal":"להיראות מודרניים בלי לאבד את החום המשפחתי","uses":["print","signage","packaging"],"style":["classic","handmade"],"language":["he","ar"]}',
    300000, 600000, needed);
  perform demo.act('designer_owner');
  q1 := public.submit_quote(rfq1, nour, 420000, 14, 'לוגו, פלטת צבעים, טיפוגרפיה ותבנית לשקית ולשלט', 3, true, 'שימוש מלא ללא הגבלה', current_date + 30);
  perform demo.act('agency_owner');
  q2 := public.submit_quote(rfq1, agency, 580000, 21, 'מחקר, 3 כיווני עיצוב, ספר מותג מלא', 2, true, 'שימוש מלא', current_date + 30);
  perform demo.act('business_customer');
  o_logo := public.accept_quote(q1, 'digital', null, 'מתרגשים! נשלח תמונות של המאפייה');
  perform demo.move('designer_owner', o_logo, '{accepted,in_production}');
  perform demo.backdate(o_logo, 5);

  -- commercial: open, one quote waiting for the customer
  perform demo.act('business_customer');
  rfq2 := public.create_quote_request(bakery, demo.cat('commercials'), null, null, 'סרטון לפתיחת הסניף החדש',
    '{"goal":"להביא קהל לפתיחה","length":"30","format":["9x16","16x9"],"platforms":["instagram","facebook","tiktok"],"script":"need","services":["shoot","edit","music"],"rights":"paid"}',
    800000, 1500000, needed);
  perform demo.act('video_owner');
  perform public.submit_quote(rfq2, films, 1250000, 18, 'תסריט, יום צילום, עריכה לשני פורמטים, מוזיקה מורשית', 2, false, 'אורגני וממומן לשנה', current_date + 20);

  -- billboard: sent to the outdoor company, quoted
  perform demo.act('customer');
  rfq3 := public.create_quote_request(dana, demo.cat('billboards'), null, outdoor, 'שלט חוצות לחודש דצמבר',
    '{"measured":"yes","notes":"קמפיין חנוכה לחנות האונליין","budget":20000}', 1500000, 2500000, needed);
  perform demo.act('outdoor_owner');
  perform public.submit_quote(rfq3, outdoor, 2160000, 7, 'כביש 22 — 4 שבועות, כולל הדפסת ויניל והתקנה', 0, false, 'תקופת הקמפיין', current_date + 14);

  -- ======================= booking by date (M23): photo shoot, exhibition booth, billboard site
  update public.offerings set config = config || '{"booking":{"enabled":true,"capacity":1,"min_notice_days":2,"horizon_days":90,"weekdays":[0,1,2,3,4,5]}}' where id = o_event;
  update public.offerings set config = config || '{"booking":{"enabled":true,"capacity":2,"min_notice_days":10,"horizon_days":180,"weekdays":[0,1,2,3,4]}}' where id = o_booth;
  update public.offerings set config = config || '{"booking":{"enabled":true,"capacity":1,"min_notice_days":7,"horizon_days":180,"weekdays":[0,1,2,3,4,5,6]}}' where id = o_bill;
  bday := current_date + 12; while extract(dow from bday) = 6 loop bday := bday + 1; end loop;
  ord13 := demo.buy('customer', dana, o_event, jsonb_build_object('quantity', 1, 'date', bday::text), demo.auto_brief('event-photography', 'השקת קולקציה בחנות'), 'digital', null, null);
  perform demo.move('photographer', ord13, '{accepted}');
  insert into public.booking_blocks(org_id, day, note, created_by) values (photo, current_date + 5 + (case when extract(dow from current_date + 5) = 6 then 1 else 0 end), 'חופשה', demo.uid('photographer'));

  -- ======================= deals and coupons (M22)
  insert into public.promotions(org_id, title, kind, value, offering_ids, ends_at, created_by)
  values (print_org, 'מבצע חורף על מדבקות', 'percent', 20, array[o_stickers], now() + interval '30 days', demo.uid('print_owner'));
  insert into public.promotions(org_id, title, kind, value, code, min_subtotal, max_uses, created_by)
  values (brandit, 'קופון פתיחה', 'percent', 15, 'OPENING15', 100000, 50, demo.uid('promo_owner'));
  insert into public.promotions(org_id, title, kind, value, ends_at, created_by)
  values (webloom, '300 ₪ הנחה לדפי נחיתה בדצמבר', 'amount', 30000, now() + interval '25 days', demo.uid('web_owner'));

  -- ======================= orders and quotes for the newer business types
  -- branded mugs for the bakery opening: accepted
  ord10 := demo.buy('business_customer', bakery, o_mugs, '{"quantity":200,"options":{"sides":"one"}}', '{"goal":"מתנה לאורחים בפתיחת הסניף","details":"לוגו המאפייה בזהב על ספל לבן","notes":"לחלוקה בפתיחת הסניף"}', 'shipping', addr, null);
  perform demo.move('promo_owner', ord10, '{accepted}');
  -- website copy for Dana: in production
  ord11 := demo.buy('customer', dana, o_copy, '{"quantity":1}', '{"goal":"טקסטים לחנות אונליין לתכשיטים בעבודת יד","length":"כ-900 מילים","notes":"טון חם ואישי"}', 'digital', null, null);
  perform demo.move('copy_owner', ord11, '{accepted,in_production}');
  -- monthly ads management for the bakery: running
  ord12 := demo.buy('business_customer', bakery, o_ads, '{"quantity":1}', '{"goal":"הזמנות לעוגות חג","channels":["meta","google"],"ads_budget":3000}', 'digital', null, null);
  perform demo.move('digital_owner', ord12, '{accepted,in_production}');
  perform demo.backdate(ord12, 9);
  -- launch event: open request, one quote from the events company
  perform demo.act('business_customer');
  rfq4 := public.create_quote_request(bakery, demo.cat('launches-conferences'), null, null, 'אירוע פתיחה לסניף החדש',
    jsonb_build_object('event_type','אירוע פתיחה לסניף','event_date',(current_date + 30)::text,'guests',150,'goal','להביא את השכונה לפתיחה ולהכיר את הסניף','notes','מתחם חיצוני ליד הסניף, במה קטנה, תאורה ושילוט ממותג'), 1500000, 3000000, needed);
  perform demo.act('events_owner');
  perform public.submit_quote(rfq4, gala, 2380000, 20, 'קונספט, במה קטנה, תאורה, שילוט ממותג וצוות הקמה ופירוק', 1, false, 'לאירוע אחד', current_date + 21);
  -- landing page for Dana: accepted quote → order → work opened and steps assigned
  perform demo.act('customer');
  rfq5 := public.create_quote_request(dana, demo.cat('landing-pages'), null, webloom, 'דף נחיתה לקולקציית חנוכה',
    '{"languages":["he","ar"],"goal":"מכירות","notes":"צריך טופס הזמנה ותמונות מוצרים"}', 300000, 600000, needed);
  perform demo.act('web_owner');
  q5 := public.submit_quote(rfq5, webloom, 520000, 12, 'עיצוב ופיתוח בעברית ובערבית, טופס הזמנה, חיבור לאנליטיקס', 2, false, 'שימוש מלא', current_date + 14);
  perform demo.act('customer');
  o_lpord := public.accept_quote(q5, 'digital', null, 'מעולה, מצרפת תמונות בהמשך');
  perform demo.move('web_owner', o_lpord, '{accepted,in_production}');
  perform demo.act('web_owner');
  wp := public.start_order_work(o_lpord, array['אפיון ומבנה העמוד', 'עיצוב', 'פיתוח', 'בדיקות בטלפון', 'עלייה לאוויר']);
  update public.tasks set status = 'done', assignee_id = demo.uid('web_owner') where project_id = wp and sort = 1;
  update public.tasks set status = 'in_progress', assignee_id = demo.uid('web_developer'), due_date = current_date + 3 where project_id = wp and sort = 2;
  update public.tasks set assignee_id = demo.uid('web_developer'), due_date = current_date + 8 where project_id = wp and sort = 3;

  -- ======================= conversations
  perform demo.act('business_customer');
  conv := public.order_conversation(ord2);
  perform public.send_message(conv, bakery, 'היי, אפשר להוסיף את כתובת הסניף החדש בתחתית הפלייר?');
  perform demo.act('print_sales');
  perform public.send_message(conv, print_org, 'בטח, עדי מעדכנת את הקובץ ותשלח הגהה עד הצהריים.');
  perform demo.act('business_customer');
  conv := public.start_conversation(bakery, nour, 'שאלה על אריזות לעוגיות');
  perform public.send_message(conv, bakery, 'אחרי הלוגו נרצה גם קופסת עוגיות. את עושה גם אריזות?');
  perform demo.act('designer_owner');
  perform public.send_message(conv, nour, 'כן! נסגור קודם את הלוגו ואז אשלח הצעה לאריזה.');

  -- ======================= support
  perform demo.act('business_customer');
  tk := public.open_ticket(bakery, 'order', 'מתי מגיעים למדידה לשלט?', 'ההזמנה אושרה לפני יומיים ועוד לא קבענו מדידה.', ord6);
  perform demo.act('platform_support');
  perform public.assign_ticket(tk, demo.uid('platform_support'));
  perform public.reply_ticket(tk, 'פנינו לשלטי הצפון — המתקין יתקשר אליכם היום לתיאום.', false);
  perform public.reply_ticket(tk, 'הספק מגיב תוך 24 שעות בדרך כלל. לבדוק שוב מחר.', true);
  perform demo.act('customer');
  tk := public.open_ticket(dana, 'account', 'איך מוסיפים עוד משתמש לסביבת העבודה?', 'אני רוצה לצרף את השותפה שלי.');
  perform demo.act('platform_support');
  perform public.reply_ticket(tk, 'בסביבת העבודה ← צוות ← הזמנת חבר. אפשר לבחור לה הרשאות.', false);
  perform public.set_ticket_status(tk, 'resolved');

  -- ======================= Business OS: agency
  perform demo.act('agency_owner');
  insert into public.contacts(org_id, kind, name, company, email, phone, source, linked_org_id, tags, created_by) values
    (agency, 'client', 'יוסי מזרחי', 'מאפיית השקד', 'business-customer@demo.tunnel.test', '0500000000', 'marketplace', bakery, '{מסעדנות}', demo.uid('agency_owner')) returning id into c_bakery;
  insert into public.contacts(org_id, kind, name, company, email, source, tags, created_by) values
    (agency, 'client', 'רינת שגב', 'רשת צעד — נעליים', 'rinat@shoes.example', 'referral', '{קמעונאות,ריטיינר}', demo.uid('agency_owner')) returning id into c_shoes;
  insert into public.contacts(org_id, kind, name, company, source, lead_stage, created_by) values
    (agency, 'lead', 'ד״ר סמיר עודה', 'מרפאת שיניים נצרת', 'website', 'proposal', demo.uid('agency_owner')) returning id into c_clinic;
  insert into public.contacts(org_id, kind, name, company, source, lead_stage, created_by) values
    (agency, 'lead', 'מיכל דהן', 'סטודיו פילאטיס', 'social', 'new', demo.uid('agency_owner')) returning id into c_lead1;
  insert into public.contacts(org_id, kind, name, company, source, lead_stage, created_by) values
    (agency, 'lead', 'אחמד זועבי', 'מוסך זועבי', 'referral', 'contacted', demo.uid('agency_owner')) returning id into c_lead2;
  insert into public.contacts(org_id, kind, name, company, source, lead_stage, created_by) values
    (agency, 'lead', 'ליאת ברק', 'חנות פרחים', 'website', 'lost', demo.uid('agency_owner')) returning id into c_lead3;
  insert into public.contacts(org_id, kind, name, company, linked_org_id, created_by) values
    (agency, 'supplier', 'אורלי כהן', 'דפוס אורלי', print_org, demo.uid('agency_owner'));

  insert into public.projects(org_id, client_id, title, description, status, start_date, due_date, budget, manager_id, created_by)
  values (agency, c_shoes, 'קמפיין חורף — רשת צעד', 'קמפיין ממומן + פוסטרים בחנויות + 8 ריילס', 'active', current_date - 10, current_date + 20, 1800000, demo.uid('agency_owner'), demo.uid('agency_owner'))
  returning id into p1;
  insert into public.projects(org_id, client_id, title, status, start_date, due_date, budget, manager_id, created_by)
  values (agency, c_bakery, 'דף נחיתה לסניף החדש', 'planning', current_date + 3, current_date + 30, 650000, demo.uid('agency_owner'), demo.uid('agency_owner'))
  returning id into p2;
  insert into public.projects(org_id, client_id, title, status, start_date, due_date, budget, created_by)
  values (agency, c_shoes, 'סטוריז לסוף עונה', 'done', current_date - 40, current_date - 15, 300000, demo.uid('agency_owner')) returning id into p3;
  insert into public.project_members(project_id, user_id) values (p1, demo.uid('agency_employee')), (p1, demo.uid('agency_social')), (p2, demo.uid('agency_employee'));
  insert into public.tasks(org_id, project_id, title, status, priority, assignee_id, due_date, created_by) values
    (agency, p1, 'קונספט קריאייטיב — 3 כיוונים', 'done', 'high', demo.uid('agency_employee'), current_date - 6, demo.uid('agency_owner')),
    (agency, p1, 'עיצוב פוסטר לחנויות', 'review', 'high', demo.uid('agency_employee'), current_date + 1, demo.uid('agency_owner')),
    (agency, p1, 'תסריטים ל-8 ריילס', 'in_progress', 'normal', demo.uid('agency_social'), current_date + 4, demo.uid('agency_owner')),
    (agency, p1, 'הקמת קהלים בקמפיין מטא', 'todo', 'urgent', demo.uid('agency_social'), current_date + 2, demo.uid('agency_owner')),
    (agency, p1, 'הזמנת פוסטרים מבית הדפוס', 'done', 'normal', demo.uid('agency_owner'), current_date - 4, demo.uid('agency_owner')),
    (agency, p2, 'אפיון דף נחיתה', 'todo', 'normal', demo.uid('agency_employee'), current_date + 6, demo.uid('agency_owner')),
    (agency, null, 'לחזור למרפאת השיניים עם הצעה', 'todo', 'high', demo.uid('agency_owner'), current_date + 1, demo.uid('agency_owner'));
  select id into t from public.tasks where project_id = p1 and title like 'קונספט%';
  insert into public.time_entries(org_id, user_id, project_id, task_id, work_date, minutes, note) values
    (agency, demo.uid('agency_employee'), p1, t, current_date - 8, 240, 'סקיצות'), (agency, demo.uid('agency_employee'), p1, t, current_date - 7, 180, 'הצגה ללקוח'),
    (agency, demo.uid('agency_social'), p1, null, current_date - 2, 120, 'מחקר מתחרים');

  insert into public.biz_documents(org_id, kind, client_id, project_id, status, items, notes, created_by) values
    (agency, 'quote', c_shoes, p1, 'accepted', '[{"description":"קריאייטיב וקונספט","qty":1,"unit_price":600000},{"description":"ניהול קמפיין ממומן (חודש)","qty":2,"unit_price":250000},{"description":"הפקת ריילס","qty":8,"unit_price":87500}]', 'תקציב המדיה משולם ישירות למטא', demo.uid('agency_owner'))
    returning id into d1;
  insert into public.biz_documents(org_id, kind, client_id, project_id, status, items, created_by) values
    (agency, 'work_order', c_shoes, p1, 'sent', '[{"description":"40 פוסטרים 50×70 — דפוס אורלי","qty":40,"unit_price":4500}]', demo.uid('agency_owner')) returning id into d2;
  insert into public.biz_documents(org_id, kind, client_id, project_id, status, items, created_by) values
    (agency, 'invoice_record', c_shoes, p3, 'paid', '[{"description":"סטוריז לסוף עונה","qty":1,"unit_price":300000}]', demo.uid('agency_owner')) returning id into d3;
  insert into public.biz_documents(org_id, kind, client_id, status, items, valid_until, created_by) values
    (agency, 'quote', c_clinic, 'sent', '[{"description":"מיתוג מרפאה","qty":1,"unit_price":450000},{"description":"אתר תדמית","qty":1,"unit_price":900000}]', current_date + 14, demo.uid('agency_owner'));
  insert into public.finance_entries(org_id, kind, amount, entry_date, category, description, contact_id, project_id, document_id, created_by) values
    (agency, 'income', 300000, current_date - 15, 'services', 'סטוריז לסוף עונה', c_shoes, p3, d3, demo.uid('agency_owner')),
    (agency, 'income', 900000, current_date - 9, 'services', 'מקדמה — קמפיין חורף', c_shoes, p1, d1, demo.uid('agency_owner')),
    (agency, 'expense', 180000, current_date - 4, 'suppliers', 'פוסטרים — דפוס אורלי', null, p1, d2, demo.uid('agency_owner')),
    (agency, 'expense', 120000, current_date - 6, 'subcontractors', 'צלם לריילס', null, p1, null, demo.uid('agency_owner')),
    (agency, 'expense', 25000, current_date - 20, 'software', 'מנויי תוכנה', null, null, null, demo.uid('agency_owner')),
    (agency, 'expense', 450000, current_date - 25, 'rent', 'שכירות משרד', null, null, null, demo.uid('agency_owner'));

  -- versions (M46): products that include revision rounds
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'offerings' and column_name = 'revisions') then
    execute $s$ update public.offerings set revisions = 2 where slug in ('logo', 'copy-pack') and org_id in (select id from public.organizations where slug in ('nour-design-demo', 'wordsmith-demo')) $s$;
  end if;

  -- monthly packages (M47): what each month includes; the ad budget stays separate
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'offerings' and column_name = 'package_terms') then
    execute $s$ update public.offerings set package_terms = '{"items":[{"label":"פוסטים","qty":12},{"label":"ריילס","qty":4},{"label":"סטוריז","qty":8},{"label":"דוח חודשי","qty":1}],"min_months":3,"notice_days":30,"extras":"יום צילום ותוכן ממומן נוסף","ad_budget":"optional","ad_budget_note":"מומלץ מ-1,500 ₪ לחודש."}'
      where slug = 'monthly' and org_id = (select id from public.organizations where slug = 'linoy-social-demo') $s$;
    execute $s$ update public.offerings set package_terms = '{"items":[{"label":"ניהול קמפיינים במטא ובגוגל","qty":1},{"label":"ישיבת אופטימיזציה","qty":2},{"label":"דוח ביצועים","qty":1}],"min_months":2,"notice_days":14,"extras":"עיצוב קריאייטיב חדש","ad_budget":"required","ad_budget_note":"מינימום 3,000 ₪ לחודש, משולם ישירות לפלטפורמות."}'
      where slug = 'ads-management' and org_id = (select id from public.organizations where slug = 'pixel-ads-demo') $s$;
  end if;

  -- finance center (M42): collection, supplier bills, recurring items, budgets, media pass-through
  if to_regclass('public.bills') is not null then
    execute $s$
      with inv as (
        insert into public.biz_documents(org_id, kind, client_id, project_id, status, issue_date, items, created_by) values
          ($1, 'invoice_record', $2, $4, 'sent', current_date - 45, '[{"description":"קמפיין חורף — שלב ראשון","qty":1,"unit_price":1000000}]', $5),
          ($1, 'invoice_record', $3, null, 'sent', current_date - 10, '[{"description":"עיצוב תפריט וחלונות לסניף","qty":1,"unit_price":400000}]', $5)
        returning id, client_id)
      insert into public.doc_payments(org_id, document_id, amount, paid_on, method, reference, created_by)
      select $1, id, 590000, current_date - 10, 'bank_transfer', 'העברה 4471', $5 from inv where client_id = $2
    $s$ using agency, c_shoes, c_bakery, p1, demo.uid('agency_owner');
    execute $s$
      insert into public.payment_reminders(org_id, document_id, channel, note, created_by)
      select $1, d.id, 'phone', 'רינת אמרה שהיתרה תועבר בסוף החודש', $2 from public.biz_documents d
      where d.org_id = $1 and d.kind = 'invoice_record' and d.status = 'sent' and d.issue_date = current_date - 45
    $s$ using agency, demo.uid('agency_owner');
    execute $s$
      with s as (insert into public.contacts(org_id, kind, name, company, email, created_by)
                 values ($1, 'subcontractor', 'טל אורן', 'עריכת וידאו — פרילנס', 'tal-editor@example.test', $2) returning id),
           o as (select id from public.contacts where org_id = $1 and kind = 'supplier' limit 1)
      insert into public.bills(org_id, supplier_id, description, reference, amount, vat, issue_date, due_date, status, paid_on, method, category, project_id, is_media, created_by)
      select $1, (select id from o), 'רול-אפים להשקה — 6 יח׳', '30112', 90000, 16200, current_date - 3, current_date + 7, 'open', null::date, null::text, 'suppliers', $3, false, $2
      union all select $1, (select id from s), 'עריכת 8 ריילס', '57', 150000, 0, current_date - 32, current_date - 2, 'open', null, null, 'subcontractors', $3, false, $2
      union all select $1, null, 'Meta Ads — תקציב מדיה רשת צעד', 'FBADS-1188', 2000000, 0, current_date - 6, current_date - 6, 'paid', current_date - 6, 'credit_card', 'advertising', $3, true, $2
    $s$ using agency, demo.uid('agency_owner'), p1;
    execute $s$
      insert into public.finance_entries(org_id, kind, amount, vat, entry_date, category, description, contact_id, project_id, is_media, created_by)
      values ($1, 'income', 2500000, 0, current_date - 8, 'advertising', 'תקציב מדיה מרשת צעד — חורף', $2, $3, true, $4)
    $s$ using agency, c_shoes, p1, demo.uid('agency_owner');
    execute $s$
      insert into public.recurring_items(org_id, kind, title, amount, category, contact_id, every, next_date, is_subscription, issue_document, created_by) values
        ($1, 'expense', 'שכירות משרד', 450000, 'rent', null, 'month', (date_trunc('month', current_date) + interval '1 month')::date, false, false, $3),
        ($1, 'expense', 'Adobe Creative Cloud — צוות', 25000, 'software', null, 'month', current_date + 5, true, false, $3),
        ($1, 'expense', 'Canva Pro', 6000, 'software', null, 'month', current_date + 12, true, false, $3),
        ($1, 'income', 'ריטיינר חודשי — רשת צעד', 800000, 'services', $2, 'month', current_date + 10, false, true, $3);
      insert into public.budgets(org_id, month, kind, category, amount) values
        ($1, date_trunc('month', current_date)::date, 'expense', 'rent', 450000), ($1, date_trunc('month', current_date)::date, 'expense', 'software', 30000),
        ($1, date_trunc('month', current_date)::date, 'expense', 'subcontractors', 200000), ($1, date_trunc('month', current_date)::date, 'expense', 'suppliers', 250000),
        ($1, date_trunc('month', current_date)::date, 'income', 'services', 2000000)
    $s$ using agency, c_shoes, demo.uid('agency_owner');
  end if;

  -- client center (M43): brands, pipeline, timeline, contracts (one up for renewal, one waiting for signature), retainer plan with usage
  if to_regclass('public.deals') is not null then
    perform set_config('tunnel.internal', 'on', true);
    execute $s$
      with b as (insert into public.client_brands(org_id, contact_id, name, colors, voice) values
          ($1, $2, 'צעד', '{#1F3A5F,#F2B705}', 'צעיר, אנרגטי, בגובה העיניים. בלי סלנג מוגזם.'),
          ($1, $2, 'צעד קידס', '{#FF6F61,#4ECDC4}', 'משפחתי ושמח, פונה להורים.') returning id, name),
      k as (insert into public.contracts(org_id, contact_id, brand_id, title, terms, starts_on, ends_on, monthly_fee, auto_renew, renewal_notice_days, status,
               terms_hash, sent_at, signed_at, signed_name, signed_meta, created_by)
            select $1, $2, b.id, 'ריטיינר סושיאל — צעד 2026',
              E'1. המשרד ינהל את עמודי האינסטגרם והפייסבוק של המותג "צעד".\n2. בכל חודש: 12 פוסטים, 4 ריילס ו-8 סטוריז.\n3. תשלום חודשי: 8,000 ₪ + מע״מ, עד ה-10 בכל חודש.\n4. תקציב המדיה משולם בנפרד ואינו חלק מהתשלום החודשי.\n5. כל צד רשאי לסיים בהודעה של 30 יום מראש.',
              current_date - 335, current_date + 20, 800000, true, 30, 'signed',
              encode(sha256(convert_to(E'1. המשרד ינהל את עמודי האינסטגרם והפייסבוק של המותג "צעד".\n2. בכל חודש: 12 פוסטים, 4 ריילס ו-8 סטוריז.\n3. תשלום חודשי: 8,000 ₪ + מע״מ, עד ה-10 בכל חודש.\n4. תקציב המדיה משולם בנפרד ואינו חלק מהתשלום החודשי.\n5. כל צד רשאי לסיים בהודעה של 30 יום מראש.', 'UTF8')), 'hex'),
              now() - interval '340 days', now() - interval '336 days', 'רינת שגב', '{"via":"link"}', $3 from b where b.name = 'צעד' returning id, brand_id)
      insert into public.service_plans(org_id, contact_id, brand_id, contract_id, title, monthly_fee, items, starts_on)
      select $1, $2, k.brand_id, k.id, 'ריטיינר סושיאל — צעד', 800000,
             '[{"key":"posts","label":"פוסטים","qty":12},{"key":"reels","label":"ריילס","qty":4},{"key":"stories","label":"סטוריז","qty":8}]', date_trunc('month', current_date - interval '335 days')::date
      from k
    $s$ using agency, c_shoes, demo.uid('agency_owner');
    execute $s$
      insert into public.plan_usage(org_id, plan_id, month, item_key, qty, status, note, approved_by_name, approved_at, created_by)
      select $1, p.id, date_trunc('month', current_date)::date, x.k, x.q, x.s, x.n, x.a, case when x.a is not null then now() - interval '2 days' end, $2
      from public.service_plans p, (values ('posts', 6::numeric, 'approved', 'פוסטים לשבוע 1–2', 'רינת שגב'), ('posts', 3, 'done', 'פוסטים לשבוע 3', null),
                                          ('reels', 3, 'done', 'ריילס מבצע חורף', null), ('reels', 2, 'pending', 'ריילס נוספים לבקשת הלקוח', null),
                                          ('stories', 5, 'approved', 'סטוריז השקה', 'רינת שגב')) x(k, q, s, n, a)
      where p.org_id = $1 and p.title = 'ריטיינר סושיאל — צעד'
    $s$ using agency, demo.uid('agency_owner');
    execute $s$
      insert into public.contracts(org_id, contact_id, title, terms, starts_on, ends_on, monthly_fee, created_by)
      values ($1, $2, 'הקמת דף נחיתה לסניף החדש', E'1. אפיון, עיצוב ובנייה של דף נחיתה אחד לסניף החדש.\n2. שני סבבי תיקונים כלולים.\n3. מחיר: 6,500 ₪ + מע״מ, 50% מקדמה.\n4. מסירה עד 30 יום מאישור התוכן.', current_date + 3, current_date + 33, null, $3)
    $s$ using agency, c_bakery, demo.uid('agency_owner');
    execute $s$
      insert into public.deals(org_id, contact_id, title, value, stage, expected_close, owner_id, created_by) values
        ($1, $2, 'מיתוג ואתר למרפאה', 1350000, 'proposal', current_date + 12, $5, $5),
        ($1, $3, 'ניהול סושיאל לסטודיו', 360000, 'new', current_date + 30, $5, $5),
        ($1, $4, 'קמפיין פתיחה למוסך', 900000, 'negotiation', current_date + 5, $5, $5),
        ($1, $6, 'ריטיינר קמפיינים 2027 — צעד', 9600000, 'negotiation', current_date + 18, $5, $5)
    $s$ using agency, c_clinic, c_lead1, c_lead2, demo.uid('agency_owner'), c_shoes;
    execute $s$
      insert into public.contact_activities(org_id, contact_id, kind, body, happened_at, created_by) values
        ($1, $2, 'meeting', 'פגישת סיכום חודש: מרוצים מהריילס, רוצים להגדיל תקציב מדיה בדצמבר.', now() - interval '6 days', $3),
        ($1, $2, 'call', 'רינת ביקשה 2 ריילס נוספים למבצע — סוכם שיירשמו כחריגה.', now() - interval '2 days', $3),
        ($1, $4, 'call', 'ד״ר עודה מבקש לראות דוגמאות של מרפאות נוספות לפני החלטה.', now() - interval '1 day', $3)
    $s$ using agency, c_shoes, demo.uid('agency_owner'), c_clinic;
    perform set_config('tunnel.internal', 'off', true);
  end if;

  -- ======================= Business OS: print house (order → project → tasks for each worker)
  perform demo.act('print_owner');
  insert into public.contacts(org_id, kind, name, company, linked_org_id, source, created_by) values
    (print_org, 'client', 'יוסי מזרחי', 'מאפיית השקד', bakery, 'marketplace', demo.uid('print_owner')) returning id into c_print;
  insert into public.contacts(org_id, kind, name, company, source, created_by) values
    (print_org, 'supplier', 'נייר הצפון', 'ספק נייר', 'direct', demo.uid('print_owner'));
  insert into public.projects(org_id, client_id, order_id, title, status, start_date, due_date, manager_id, created_by)
  values (print_org, c_print, ord2, 'פליירים לפתיחת הסניף — מאפיית השקד', 'active', current_date - 3, current_date + 2, demo.uid('print_pm'), demo.uid('print_owner'))
  returning id into pp;
  insert into public.project_members(project_id, user_id) values (pp, demo.uid('print_designer')), (pp, demo.uid('print_production'));
  insert into public.tasks(org_id, project_id, title, status, priority, assignee_id, due_date, created_by) values
    (print_org, pp, 'עיצוב פלייר והכנה לדפוס', 'done', 'high', demo.uid('print_designer'), current_date - 1, demo.uid('print_pm')),
    (print_org, pp, 'הגהה ללקוח — כתובת סניף', 'review', 'high', demo.uid('print_designer'), current_date, demo.uid('print_pm')),
    (print_org, pp, 'הדפסה וחיתוך', 'in_progress', 'normal', demo.uid('print_production'), current_date + 1, demo.uid('print_pm')),
    (print_org, pp, 'אריזה ומשלוח', 'todo', 'normal', demo.uid('print_production'), current_date + 2, demo.uid('print_pm')),
    (print_org, null, 'הזמנת נייר 400 גרם', 'todo', 'urgent', demo.uid('print_owner'), current_date + 1, demo.uid('print_owner'));
  insert into public.finance_entries(org_id, kind, amount, entry_date, category, description, project_id, created_by) values
    (print_org, 'expense', 140000, current_date - 5, 'materials', 'נייר ודיו', pp, demo.uid('print_finance')),
    (print_org, 'expense', 900000, current_date - 25, 'rent', 'שכירות מפעל', null, demo.uid('print_finance')),
    (print_org, 'income', 220000, current_date - 18, 'printing', 'הזמנה טלפונית — הזמנות לחתונה', null, demo.uid('print_finance'));

  -- ======================= Business OS: signage (field work for the installer)
  perform demo.act('signage_owner');
  insert into public.contacts(org_id, kind, name, company, linked_org_id, source, created_by) values
    (signs, 'client', 'יוסי מזרחי', 'מאפיית השקד', bakery, 'marketplace', demo.uid('signage_owner')) returning id into c_print;
  insert into public.projects(org_id, client_id, order_id, title, status, start_date, due_date, manager_id, created_by)
  values (signs, c_print, ord6, 'שלט חזית — מאפיית השקד', 'active', current_date, current_date + 12, demo.uid('signage_owner'), demo.uid('signage_owner'))
  returning id into ps;
  insert into public.project_members(project_id, user_id) values (ps, demo.uid('signage_installer'));
  insert into public.tasks(org_id, project_id, title, description, status, priority, assignee_id, due_date, created_by) values
    (signs, ps, 'מדידה בשטח', 'דרך הים 12, חיפה. לצלם את החזית ולמדוד גובה מהמדרכה.', 'todo', 'high', demo.uid('signage_installer'), current_date + 1, demo.uid('signage_owner')),
    (signs, ps, 'ייצור שלט אלומיניום 240×80', null, 'todo', 'normal', demo.uid('signage_owner'), current_date + 8, demo.uid('signage_owner')),
    (signs, ps, 'התקנה + צילום לפני/אחרי', null, 'todo', 'normal', demo.uid('signage_installer'), current_date + 11, demo.uid('signage_owner'));

  -- TUNNEL Outdoor (03_outdoor.sql, after M25)
  if to_regprocedure('demo.seed_outdoor(uuid,uuid,uuid)') is not null then perform demo.seed_outdoor(outdoor, dana, bakery); end if;

  -- email center: Dana opted in to marketing; two addresses that bounced / complained (fictional .test domains)
  if to_regclass('public.marketing_consents') is not null then
    perform set_config('request.jwt.claims', '', true);   -- seeded as the system, not as a demo user (keeps the audit log honest)
    execute 'insert into public.marketing_consents(user_id, consent, source) select id, true, ''signup'' from public.profiles where email = ''customer@demo.tunnel.test'' on conflict do nothing';
    execute 'insert into public.email_suppressions(email, reason, note) values (''old-address@bounce.test'', ''bounce'', ''550 mailbox not found''), (''no-thanks@complaint.test'', ''complaint'', null) on conflict do nothing';
  end if;
  -- payments (test provider, no money): completed and in-production orders paid by test card, one bank transfer awaiting
  -- confirmation, one partial refund; the completed orders' money is available for a payout
  if to_regclass('public.payments') is not null then
    perform set_config('request.jwt.claims', '', true);
    update public.feature_flags set enabled = true where key = 'payments.test';
    execute $p$
      with paid as (
        insert into public.payments(order_id, buyer_org_id, vendor_org_id, amount, method, provider, status, test, created_by, confirmed_at, created_at)
        select o.id, o.buyer_org_id, o.vendor_org_id, o.total, 'test_card', 'tunnel_test', 'succeeded', true, o.buyer_user_id, o.created_at + interval '2 hours', o.created_at + interval '2 hours'
          from public.orders o where o.status in ('completed', 'delivered', 'ready') or (o.status = 'in_production' and o.total > 0 and o.source <> 'outdoor')
        returning order_id)
      select public.payments_sync(order_id) from paid $p$;
    execute $p$
      insert into public.payments(order_id, buyer_org_id, vendor_org_id, amount, method, provider, status, reference, created_by)
      select o.id, o.buyer_org_id, o.vendor_org_id, o.total, 'bank_transfer', 'manual', 'pending', 'HAP-' || right(o.number, 5), o.buyer_user_id
        from public.orders o join public.organizations v on v.id = o.vendor_org_id where v.slug = 'north-signs-demo' and o.status = 'accepted' $p$;
    execute $p$
      with r as (update public.payments p set refunded = least(5000, p.amount) from public.orders o join public.organizations v on v.id = o.vendor_org_id
                  where p.order_id = o.id and v.slug = 'omer-photo-demo' and o.status = 'delivered' returning p.id, p.order_id, p.created_by, least(5000, p.amount) as amt)
      insert into public.refunds(payment_id, order_id, amount, reason, created_by) select id, order_id, amt, 'הנחה על איחור במסירה', created_by from r $p$;
    perform public.payments_sync(p.order_id) from public.payments p where p.refunded > 0;
  end if;
  -- Store Manager: Orly Print's full store (gallery, contact, collections, featured, a package) and 30 days of view counts
  -- Operations: North Signs measures and installs with a van and vinyl stock; Omer books shoot days with gear; Orly runs the press
  if to_regclass('public.jobs') is not null then
    perform set_config('tunnel.internal', 'on', true);
    execute $s$
      with o as (select id, slug from public.organizations where slug in ('north-signs-demo', 'omer-photo-demo', 'orly-print-demo'))
      insert into public.resources(org_id, kind, name, unit, stock, min_stock)
      select o.id, x.k, x.n, x.u, x.s, x.m from o join (values
        ('north-signs-demo', 'vehicle', 'רכב התקנות', null, null::numeric, null::numeric), ('north-signs-demo', 'equipment', 'במה ניידת 6 מ׳', null, null, null),
        ('north-signs-demo', 'material', 'ויניל מודבק', 'מ״ר', 64, 20), ('north-signs-demo', 'material', 'לוח PVC 5 מ״מ', 'יח׳', 8, 10),
        ('omer-photo-demo', 'equipment', 'מצלמה Sony A7 IV', null, null, null), ('omer-photo-demo', 'equipment', 'ערכת תאורה', null, null, null), ('omer-photo-demo', 'location', 'סטודיו חיפה', null, null, null),
        ('orly-print-demo', 'machine', 'מכונת דיגיטל HP Indigo', null, null, null), ('orly-print-demo', 'machine', 'חיתוך גיליוטינה', null, null, null), ('orly-print-demo', 'material', 'נייר כרומו 350 גרם', 'גיליונות', 1200, 500)
      ) x(slug, k, n, u, s, m) on x.slug = o.slug $s$;
    execute $s$
      with j as (insert into public.jobs(org_id, kind, title, starts_at, ends_at, location, status, checklist, measurements)
        select o.id, x.k, x.t, date_trunc('day', now()) + x.d, date_trunc('day', now()) + x.e, x.loc, x.st, x.cl::jsonb, x.ms::jsonb
          from public.organizations o join (values
            ('north-signs-demo', 'measurement', 'מדידת חזית — מאפיית השקד', interval '1 day 9 hours', interval '1 day 10 hours', 'רחוב הנביאים 12, חיפה', 'planned', '[{"text":"צילום החזית","done":false},{"text":"בדיקת חשמל לתאורה","done":false}]', '[{"label":"חזית ראשית","width_cm":420,"height_cm":90,"qty":1,"material":"ויניל"},{"label":"חלון ראווה","width_cm":180,"height_cm":120,"qty":2,"material":"ויניל"}]'),
            ('north-signs-demo', 'installation', 'התקנת שלט — מספרת הדר', interval '2 days 8 hours', interval '2 days 13 hours', 'שדרות הנשיא 40, חיפה', 'planned', '[{"text":"אישור בעל הנכס","done":true},{"text":"הבאת סולם","done":false}]', '[{"label":"שלט חזית","width_cm":300,"height_cm":70,"qty":1,"material":"PVC"}]'),
            ('omer-photo-demo', 'shoot', 'צילומי תפריט — מסעדת הנמל', interval '3 days 10 hours', interval '3 days 15 hours', 'מסעדת הנמל, עכו', 'planned', '[{"text":"רשימת מנות מהשף","done":true},{"text":"רקעים וצלחות","done":false}]', '[]'),
            ('orly-print-demo', 'production_run', 'הדפסת כרטיסי ביקור — 3 הזמנות', interval '1 day 8 hours', interval '1 day 11 hours', 'בית הדפוס', 'in_progress', '[{"text":"בדיקת קבצים","done":true},{"text":"חיתוך","done":false}]', '[]')
          ) x(slug, k, t, d, e, loc, st, cl, ms) on x.slug = o.slug
        returning id, org_id, kind)
      insert into public.job_resources(job_id, resource_id, qty)
      select j.id, r.id, case when r.kind = 'material' then 8 else 1 end from j join public.resources r on r.org_id = j.org_id
       where (j.kind = 'installation' and r.name in ('רכב התקנות', 'לוח PVC 5 מ״מ')) or (j.kind = 'shoot' and r.kind in ('equipment')) or (j.kind = 'production_run' and r.name = 'מכונת דיגיטל HP Indigo') $s$;
    execute $s$
      insert into public.job_crew(job_id, user_id, role)
      select j.id, demo.uid(x.k), x.r from public.jobs j join (values ('התקנת שלט — מספרת הדר', 'signage_installer', 'מתקין'), ('התקנת שלט — מספרת הדר', 'signage_owner', 'אחראי'),
        ('מדידת חזית — מאפיית השקד', 'signage_owner', 'מודד'), ('צילומי תפריט — מסעדת הנמל', 'photographer', 'צלם'), ('הדפסת כרטיסי ביקור — 3 הזמנות', 'print_production', 'מפעיל')) x(t, k, r) on x.t = j.title
       where demo.uid(x.k) is not null;
      insert into public.media_kits(org_id, headline, about, audience, rates, topics, brands, published)
      select id, 'אוכל, טיולים ומשפחה בגליל', 'יוצרת תוכן מהצפון. מצלמת ועורכת לבד, עם קהל נאמן של משפחות צעירות.',
             '[{"network":"instagram","handle":"maya.tal","followers":48200,"avg_views":12600,"engagement":4.1},{"network":"tiktok","handle":"mayatal","followers":31500,"avg_views":22000,"engagement":6.3}]',
             '[{"deliverable":"רילס + 3 סטוריז","price":350000},{"deliverable":"פוסט קרוסלה","price":220000},{"deliverable":"סרטון UGC ללא פרסום","price":180000}]',
             array['אוכל', 'טיולים', 'משפחה'], array['קפה נחת', 'מאפיית השקד'], true
        from public.organizations where slug = 'maya-tal-demo' $s$;
    perform set_config('tunnel.internal', 'off', true);
  end if;

  -- Creative Network: real appreciations, follows, a collection, a comment and an accepted credit between demo businesses
  if to_regclass('public.org_follows') is not null then
    execute $s$
      insert into public.work_likes(user_id, item_id)
      select u.id, p.id from public.portfolio_items p join public.organizations o on o.id = p.org_id,
             (select demo.uid(k) id from unnest(array['customer', 'business_customer', 'agency_owner']) k) u
       where p.published and (o.slug in ('nour-design-demo', 'omer-photo-demo') or (o.slug = 'orly-print-demo' and u.id = demo.uid('customer')))
      on conflict do nothing;
      insert into public.org_follows(user_id, org_id)
      select demo.uid('customer'), id from public.organizations where slug in ('nour-design-demo', 'omer-photo-demo', 'frame-films-demo')
      union all select demo.uid('business_customer'), id from public.organizations where slug in ('nour-design-demo', 'orly-print-demo')
      on conflict do nothing;
      with c as (insert into public.work_collections(user_id, name) values (demo.uid('customer'), 'רעיונות למיתוג') returning id)
      insert into public.work_saves(collection_id, item_id)
      select c.id, p.id from c, public.portfolio_items p join public.organizations o on o.id = p.org_id where o.slug = 'nour-design-demo' and p.published;
      insert into public.work_comments(item_id, user_id, body)
      select p.id, demo.uid('business_customer'), 'עבודה נקייה ומדויקת — בדיוק הכיוון שחיפשנו למאפייה.'
        from public.portfolio_items p join public.organizations o on o.id = p.org_id where o.slug = 'nour-design-demo' and p.published order by p.created_at limit 1;
      insert into public.work_credits(item_id, org_id, role, status)
      select p.id, (select id from public.organizations where slug = 'orly-print-demo'), 'הדפסה', 'accepted'
        from public.portfolio_items p join public.organizations o on o.id = p.org_id where o.slug = 'nour-design-demo' and p.published order by p.created_at limit 1 $s$;
  end if;

  -- Marketing & Social center: Linoy runs two client brands; one post published (results typed in by hand), one with the client, two planned
  if to_regclass('public.social_posts') is not null then
    perform demo.act('social_manager');
    perform set_config('tunnel.internal', 'on', true);
    execute $s$
      with o as (select id from public.organizations where slug = 'linoy-social-demo'),
      c as (insert into public.contacts(org_id, kind, name, company, email) select o.id, 'client', x.n, x.n, x.e from o,
              (values ('קפה נחת', 'hello@nachat-cafe.test'), ('סטודיו פילאטיס גל', 'gal@pilates.test')) x(n, e) returning id, name, org_id),
      a as (insert into public.social_accounts(org_id, client_id, network, handle, profile_url)
            select c.org_id, c.id, x.net, x.h, null from c join (values ('קפה נחת', 'instagram', 'nachat.cafe'), ('קפה נחת', 'facebook', 'nachatcafe'),
                   ('סטודיו פילאטיס גל', 'instagram', 'gal.pilates'), ('סטודיו פילאטיס גל', 'tiktok', 'galpilates')) x(cn, net, h) on x.cn = c.name returning id)
      insert into public.social_posts(org_id, client_id, title, body, variants, networks, format, scheduled_at, status, published, campaign, created_by)
      select c.org_id, c.id, x.t, x.b, x.v::jsonb, x.nets, x.f, x.at, x.st, x.pub::jsonb, x.camp, demo.uid('social_manager') from c join (values
        ('קפה נחת', 'תפריט החורף', 'תפריט החורף כבר כאן ☕ מרק עדשים, שקשוקה בלחם בית ועוגת תמרים חמה. מחכים לכם בנחת.', '{}', array['instagram','facebook'], 'carousel',
          now() - interval '6 days', 'published', jsonb_build_object('instagram', jsonb_build_object('url', 'https://instagram.com/p/demo-winter', 'at', now() - interval '6 days', 'via', 'manual'),
            'facebook', jsonb_build_object('url', 'https://facebook.com/nachatcafe/posts/demo-winter', 'at', now() - interval '6 days', 'via', 'manual'))::text, 'חורף'),
        ('קפה נחת', 'הופעה חיה ביום חמישי', 'ביום חמישי ב-20:00: ערב ג׳אז חי עם יין הבית. מקומות מוגבלים — שריינו בהודעה.', '{"x":"חמישי 20:00 — ג׳אז חי בקפה נחת. שריינו מקום!"}', array['instagram','x'], 'post',
          now() + interval '3 days', 'in_review', '{}', 'חורף'),
        ('סטודיו פילאטיס גל', 'שיעור ניסיון חינם', 'מתחילים את השנה בתנועה: שיעור ניסיון ראשון עלינו. קבוצות קטנות, יחס אישי.', '{}', array['instagram','tiktok'], 'reel',
          now() + interval '8 days', 'draft', '{}', null),
        ('סטודיו פילאטיס גל', '5 תרגילים לגב', 'חמישה תרגילים פשוטים לגב חזק — לשמור ולנסות בבית.', '{}', array['instagram'], 'carousel',
          now() + interval '12 days', 'approved', '{}', null)
      ) x(cn, t, b, v, nets, f, at, st, pub, camp) on x.cn = c.name $s$;
    execute $s$
      insert into public.social_feedback(post_id, author_name, decision, comment)
      select id, 'נטע (קפה נחת)', 'approved', 'מעולה, אפשר לעלות' from public.social_posts where title = 'תפריט החורף';
      insert into public.social_feedback(post_id, author_name, decision, comment, internal)
      select id, 'לינוי אשכנזי', 'approved', 'אושר פנימית — תוכן קבוע', true from public.social_posts where title = '5 תרגילים לגב';
      insert into public.social_metrics(post_id, network, source, reach, impressions, likes, comments, shares, saves, recorded_at, entered_by)
      select p.id, x.n, 'manual', x.r, x.i, x.l, x.c, x.s, x.sv, now() - interval '1 day', demo.uid('social_manager')
        from public.social_posts p, (values ('instagram', 4820, 6310, 312, 27, 18, 41), ('facebook', 1960, 2440, 88, 9, 6, 3)) x(n, r, i, l, c, s, sv)
       where p.title = 'תפריט החורף' $s$;
    perform set_config('tunnel.internal', 'off', true);
  end if;

  -- Campaign Marketplace: the bakery plans its branch opening as one campaign across several businesses
  if to_regclass('public.buyer_campaigns') is not null then
    perform demo.act('business_customer');
    perform set_config('tunnel.internal', 'on', true);
    execute $s$
      with c as (insert into public.buyer_campaigns(buyer_org_id, created_by, name, goal, budget, starts_on, ends_on, status)
                 values ($1, demo.uid('business_customer'), 'פתיחת הסניף החדש', 'להביא את השכונה לפתיחה: מיתוג מחודש, סרטון, אירוע, דפוס ושלט חוצות — הכל מתואם לאותו שבוע.',
                         6000000, current_date + 21, current_date + 45, 'active') returning id)
      insert into public.campaign_lines(campaign_id, category_id, title, brief, budget, due_on, quote_request_id, order_id, vendor_org_id, sort)
      select c.id, x.cat, x.title, x.brief, x.budget, x.due, x.rfq, x.ord, x.vend, x.sort from c, (values
        (demo.cat('logo'), 'מיתוג מחדש', 'לוגו, צבעים ותבנית לשקית ולשלט', 600000, current_date + 10, $2, $3, (select vendor_org_id from public.orders where id = $3), 1),
        (demo.cat('commercials'), 'סרטון פתיחה', 'סרטון קצר לרשתות ולמסך בסניף', 1500000, current_date + 18, $4, null::uuid, null::uuid, 2),
        (demo.cat('launches-conferences'), 'אירוע פתיחה', 'במה קטנה, תאורה ושילוט ממותג', 3000000, current_date + 30, $5, null::uuid, null::uuid, 3),
        (demo.cat('flyers'), 'פליירים לשכונה', '2,000 פליירים עם קופון לפתיחה — אחרי המיתוג', 80000, current_date + 20, null::uuid, null::uuid, null::uuid, 4),
        (demo.cat('billboards'), 'שלט חוצות', 'שבועיים סביב הפתיחה, באזור הסניף', 800000, current_date + 21, null::uuid, null::uuid, null::uuid, 5)
      ) x(cat, title, brief, budget, due, rfq, ord, vend, sort) $s$ using bakery, rfq1, o_logo, rfq2, rfq4;
    perform set_config('tunnel.internal', 'off', true);
    update public.campaign_lines l set depends_on = d.id from public.campaign_lines d
     where d.campaign_id = l.campaign_id and d.title = 'מיתוג מחדש' and l.title = 'פליירים לשכונה';
  end if;
  if to_regclass('public.store_packages') is not null then
    execute $s$
      update public.vendor_pages vp set
        gallery = array['/demo-assets/orly-print-demo/work-1.svg', '/demo-assets/orly-print-demo/work-2.svg', '/demo-assets/orly-print-demo/work-3.svg', '/demo-assets/orly-print-demo/work-4.svg'],
        phone = '050-0000000', whatsapp = '972500000000', city = 'חיפה', address = 'רחוב הדפוס 12, חיפה (כתובת דמו)',
        hours = '{"sun":"08:00-18:00","mon":"08:00-18:00","tue":"08:00-18:00","wed":"08:00-18:00","thu":"08:00-18:00","fri":"08:00-13:00"}',
        featured = (select array_agg(o.id order by o.slug) from public.offerings o where o.org_id = vp.org_id and o.slug in ('business-cards', 'flyers'))
      where vp.org_id = (select id from public.organizations where slug = 'orly-print-demo') $s$;
    execute $s$
      with org as (select id from public.organizations where slug = 'orly-print-demo'),
      c as (insert into public.store_collections(org_id, name, translations, sort)
            select org.id, x.name, x.tr::jsonb, x.sort from org, (values ('כרטיסים ומדבקות', '{"ar":"بطاقات وملصقات","en":"Cards & stickers"}', 1),
                                                                    ('שיווק מודפס', '{"ar":"تسويق مطبوع","en":"Printed marketing"}', 2)) x(name, tr, sort)
            returning id, name, org_id)
      insert into public.store_collection_items(collection_id, offering_id, sort)
      select c.id, o.id, row_number() over (partition by c.id order by o.slug)
        from c join public.offerings o on o.org_id = c.org_id
       where (c.name = 'כרטיסים ומדבקות' and o.slug in ('business-cards', 'stickers')) or (c.name = 'שיווק מודפס' and o.slug in ('flyers', 'posters')) $s$;
    execute $s$
      insert into public.store_packages(org_id, title, description, price, items, cover_path, sort)
      select g.id, 'חבילת פתיחת עסק', 'כל מה שעסק חדש צריך ביום הראשון: כרטיסי ביקור, פליירים ומדבקות לוגו — בעיצוב אחיד ובמחיר אחד.',
             19900, jsonb_build_array(
               jsonb_build_object('offering_id', (select id from public.offerings where org_id = g.id and slug = 'business-cards'), 'qty', 500),
               jsonb_build_object('offering_id', (select id from public.offerings where org_id = g.id and slug = 'flyers'), 'qty', 1000),
               jsonb_build_object('offering_id', (select id from public.offerings where org_id = g.id and slug = 'stickers'), 'qty', 200)),
             '/demo-assets/products/business-cards.svg', 1
        from public.organizations g where g.slug = 'orly-print-demo' $s$;
    if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'vendor_pages' and column_name = 'policies') then
      execute $s$
        update public.vendor_pages set policies = jsonb_build_object(
          'cancellation', 'אפשר לבטל בלי עלות עד שמאשרים הדפסה. אחרי אישור הקובץ — ההזמנה נכנסת לייצור ואי אפשר לבטל.',
          'files', 'מקבלים PDF ביחס 1:1 עם 3 מ״מ גלישה. שולחים הדמיה לאישור לפני כל הדפסה.',
          'delivery', 'איסוף מהסטודיו בחיפה בימים א׳–ה׳. משלוח לכל הארץ תוך 2–4 ימי עסקים.',
          'returns', 'פגם בהדפסה — מדפיסים מחדש בלי עלות. טעות בקובץ שאושר אינה מכוסה.')
         where org_id = (select id from public.organizations where slug = 'orly-print-demo') $s$;
    end if;
    execute $s$
      insert into public.store_views(org_id, offering_id, day, views)
      select o.org_id, o.id, current_date - d, 3 + ((d * 7 + length(o.slug) * 3) % 17)
        from public.offerings o join public.organizations g on g.id = o.org_id and g.slug = 'orly-print-demo', generate_series(1, 30) d
      union all
      select g.id, null, current_date - d, 20 + ((d * 11) % 29) from public.organizations g, generate_series(1, 30) d where g.slug = 'orly-print-demo' $s$;
  end if;
  -- brand center (M51): the bakery's own brand (files are added by people, never invented here)
  if to_regclass('public.brand_file_shares') is not null then
    execute $s$insert into public.client_brands(org_id, name, colors, fonts, voice, guidelines)
      select id, 'מאפיית השקד', array['#7A3E1D', '#F4E3C9', '#2B2B2B'], array['Rubik', 'Frank Ruhl Libre'], 'חם, משפחתי, בלי סימני קריאה',
             'הלוגו תמיד על רקע בהיר. מרווח של חצי גובה הלוגו מכל צד. לא למתוח ולא לשנות צבעים.'
        from public.organizations where slug = 'almond-bakery-demo'$s$;
  end if;
  -- team chat (M52): a short morning thread in the agency's general channel
  if to_regclass('public.team_channels') is not null then
    perform demo.act('agency_owner');
    execute $s$select public.send_team_message(public.team_general_channel(demo.org('gal-agency-demo')), 'בוקר טוב! היום סוגרים את הפוסטים של צעד לשבוע הבא.')$s$;
    perform demo.act('agency_employee');
    execute $s$select public.send_team_message(public.team_general_channel(demo.org('gal-agency-demo')), 'עליי. אעלה טיוטות עד הצהריים.')$s$;
  end if;
  -- milestones (M53): the agency's winter campaign in three paid stages (the first one billed and paid)
  if to_regclass('public.project_milestones') is not null then
    perform demo.act('agency_owner');
    execute $s$
      with p as (select id from public.projects where title = 'קמפיין חורף — רשת צעד' and org_id = demo.org('gal-agency-demo'))
      select public.save_milestone(p.id, null, x.t, current_date + x.d, x.a) from p,
        (values ('קונספט וקריאייטיב', -10, 450000, 1), ('הפקת סרטון ובאנרים', 6, 900000, 2), ('הרצה ודוח ביצועים', 30, 350000, 3)) x(t, d, a, o) order by x.o$s$;
    execute $s$select public.bill_milestone(m.id) from public.project_milestones m where m.title = 'קונספט וקריאייטיב' and m.org_id = demo.org('gal-agency-demo')$s$;
    execute $s$insert into public.doc_payments(org_id, document_id, amount, method, reference, paid_on)
      select m.org_id, m.document_id, d.total, 'bank_transfer', 'העברה 4471', current_date - 2
        from public.project_milestones m join public.biz_documents d on d.id = m.document_id
       where m.title = 'קונספט וקריאייטיב' and m.org_id = demo.org('gal-agency-demo')$s$;
    execute $s$select public.set_milestone_done(m.id, true) from public.project_milestones m where m.title = 'הפקת סרטון ובאנרים' and m.org_id = demo.org('gal-agency-demo')$s$;
  end if;
  -- site content (M54): sample landing pages and a home banner, as TUNNEL's admins would set them up
  if to_regclass('public.landing_pages') is not null then
    perform set_config('tunnel.internal', 'on', true);
    execute $s$delete from public.site_banners; delete from public.landing_pages$s$;
    execute $s$insert into public.landing_pages(slug, kind, status, tone, title, intro, sections) values
      ('open-a-business', 'solution', 'published', 'cassis',
       '{"he":"פותחים עסק? כל המיתוג והשיווק במקום אחד","ar":"تفتحون عملًا؟ كل الهوية والتسويق في مكان واحد","en":"Opening a business? Branding and marketing in one place"}',
       '{"he":"לוגו, כרטיסי ביקור, שלט, אתר ודף אינסטגרם — מעסקים שאושרו ב-TUNNEL, בהזמנה אחת או בבקשה להצעות.","ar":"شعار وبطاقات أعمال ولافتة وموقع وصفحة إنستغرام — من أعمال معتمدة في TUNNEL.","en":"Logo, business cards, a sign, a website and an Instagram page — from businesses approved on TUNNEL."}',
       jsonb_build_array(
         jsonb_build_object('type', 'text', 'body', jsonb_build_object('he', 'מתחילים מהבסיס: זהות חזותית ברורה, חומרי דפוס לפתיחה ושלט שרואים מהרחוב. אחר כך דף עסק ברשתות וקמפיין השקה.', 'ar', 'نبدأ من الأساس: هوية بصرية واضحة ومطبوعات للافتتاح ولافتة تُرى من الشارع.', 'en', 'Start with the basics: a clear visual identity, opening print and a sign people see from the street.')),
         jsonb_build_object('type', 'categories', 'items', (select jsonb_agg(id) from public.categories where slug in ('graphic-design', 'print', 'signage', 'web-digital', 'social-media') and parent_id is null)),
         jsonb_build_object('type', 'businesses', 'items', jsonb_build_array('graphic_designer', 'print_house', 'signage', 'social_manager')))),
      ('print-houses', 'business_type', 'published', 'blue',
       '{"he":"בתי דפוס ב-TUNNEL","ar":"المطابع في TUNNEL","en":"Print houses on TUNNEL"}',
       '{"he":"חנות עם מחירון לפי כמות ונייר, הזמנות עם קבצים מוכנים להדפסה, הגהות ואישורים — ומערכת לניהול המכונות והחומרים.","ar":"متجر بتسعير حسب الكمية والورق وطلبات بملفات جاهزة للطباعة وإدارة الآلات والمواد.","en":"A store priced by quantity and paper, orders with print-ready files and proofs, and a system for machines and materials."}',
       jsonb_build_array(jsonb_build_object('type', 'businesses', 'items', jsonb_build_array('print_house')))),
      ('winter-deals', 'promotion', 'published', 'cream',
       '{"he":"מבצעי החורף של העסקים","ar":"عروض الشتاء من الأعمال","en":"Winter deals from the businesses"}',
       '{"he":"הנחות שהעסקים עצמם הגדירו — על הדפסה, צילום ושירותים דיגיטליים.","ar":"خصومات حدّدتها الأعمال نفسها.","en":"Discounts set by the businesses themselves."}',
       jsonb_build_array(jsonb_build_object('type', 'deals')))$s$;
    execute $s$insert into public.site_banners(placement, title, body, cta, href, tone, active, sort) values
      ('home_top', '{"he":"פותחים עסק? מתחילים כאן","ar":"تفتحون عملًا؟ ابدأوا هنا","en":"Opening a business? Start here"}',
       '{"he":"מיתוג, דפוס, שלט ודף עסק — מעסקים שאושרו.","ar":"هوية ومطبوعات ولافتة — من أعمال معتمدة.","en":"Branding, print, a sign and a business page — from approved businesses."}',
       '{"he":"לכל הפרטים","ar":"التفاصيل","en":"See how"}', '/l/open-a-business', 'cassis', true, 0)$s$;
    perform set_config('tunnel.internal', 'off', true);
  end if;
  -- lead forms (M57): the agency's Instagram audit form with a few real-looking (demo) requests by source
  if to_regclass('public.lead_forms') is not null then
    perform demo.act('agency_owner');
    execute $s$insert into public.lead_forms(org_id, slug, title, intro, thank_you, deal_title)
      values (demo.org('gal-agency-demo'), 'instagram-audit', 'בדיקת אינסטגרם חינם לעסק שלכם',
              'משאירים פרטים, ותוך יומיים עסקים מקבלים מאיתנו בדיקה של הדף: מה עובד, מה לשפר ואיזה תוכן כדאי להעלות.',
              'תודה! נחזור אליכם תוך יום עסקים.', 'בדיקת אינסטגרם')$s$;
    execute $s$select public.submit_lead_form(f.id, x.n, x.p, null, x.m, jsonb_build_object('source', x.s, 'medium', x.md, 'campaign', x.c))
      from public.lead_forms f, (values ('מסעדת הגפן', '050-7001122', 'רוצים יותר הזמנות', 'instagram', 'social', 'winter'),
        ('סטודיו פילאטיס לוטוס', '052-3344556', null, 'instagram', 'social', 'winter'),
        ('חנות פרחים רקפת', '054-9988776', 'דף חדש', 'facebook', 'paid', 'winter'),
        ('מוסך אלון', '053-1212343', null, 'google', 'cpc', 'brand')) x(n, p, m, s, md, c)
      where f.slug = 'instagram-audit' and f.org_id = demo.org('gal-agency-demo')$s$;
    execute $s$update public.deals set stage = 'won', value = 450000 where org_id = demo.org('gal-agency-demo') and title like 'בדיקת אינסטגרם — מסעדת הגפן'$s$;
  end if;
  -- abandoned carts (M58): Yael (copywriting studio) left two print products in her cart two days ago; the daily run reminds her once
  if to_regclass('public.cart_reminders') is not null then
    execute $s$insert into public.cart_items(user_id, offering_id, selection, brief, created_at)
      select demo.uid('copy_owner'), f.id,
             case when f.config->'pricing'->>'mode' = 'fixed' then '{"quantity":1}'::jsonb
                  else jsonb_build_object('quantity', (f.config->'pricing'->'quantity'->>'min')::int,
                         'options', jsonb_build_object(f.config->'options'->0->>'key', f.config->'options'->0->'choices'->0->>'value')) end,
             '{"has_design": "yes"}'::jsonb, now() - interval '2 days'
        from public.offerings f where f.org_id = demo.org('orly-print-demo') and f.title in ('פוסטרים 50×70', 'מדבקות בחיתוך')$s$;
    execute $s$select public.cart_reminders_run(now())$s$;
  end if;
  -- repeat orders (M59): the print house expects business cards to be reordered after 25 days
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'offerings' and column_name = 'reorder_days') then
    execute $s$update public.offerings set reorder_days = 25 where org_id = demo.org('orly-print-demo') and title = 'כרטיסי ביקור פרימיום'$s$;
  end if;
  -- approvals, automations and usage rights (M63) at the agency
  if to_regclass('public.approval_requests') is not null then
    perform demo.act('agency_employee');
    execute $s$select public.request_approval(demo.org('gal-agency-demo'), 'expense', 'חבילת תמונות מאגר לקמפיין החורף', '12 תמונות ברישיון מסחרי, לאתר ולרשתות', 48000, null)$s$;
    execute $s$select public.request_approval(demo.org('gal-agency-demo'), 'discount', '10% הנחה לרשת צעד על הריטיינר', 'הלקוח ביקש לקראת חידוש השנה', null, null)$s$;
    perform demo.act('agency_owner');
    execute $s$insert into public.org_automations(org_id, recipe, enabled, days) values
      (demo.org('gal-agency-demo'), 'task_due', true, 1), (demo.org('gal-agency-demo'), 'deal_idle', true, 14),
      (demo.org('gal-agency-demo'), 'rights_expiring', true, 30), (demo.org('gal-agency-demo'), 'approval_waiting', true, 2)$s$;
    execute $s$insert into public.media_rights(org_id, title, media_kind, source, licensor, license, usage_scope, territories, starts_on, expires_on) values
      (demo.org('gal-agency-demo'), 'תמונות חורף — מאגר', 'image', 'stock', 'מאגר תמונות', 'רישיון מסחרי סטנדרטי', 'אתר ורשתות חברתיות, בלי דפוס', 'ישראל', current_date - 60, current_date + 20),
      (demo.org('gal-agency-demo'), 'מוזיקה לסרטון ההשקה', 'music', 'licensed', 'ספריית מוזיקה', 'רישיון לשנה', 'סרטונים ברשתות', 'עולמי', current_date - 340, current_date + 25),
      (demo.org('gal-agency-demo'), 'גופן המותג של צעד', 'font', 'client', 'רשת צעד', 'רישיון שולחני ואינטרנט', 'כל החומרים של הלקוח', null, null, null),
      (demo.org('gal-agency-demo'), 'צילומי חנות 2025', 'image', 'creator', 'עומר בן דוד', 'זכויות מלאות ללקוח', 'כל שימוש', null, current_date - 400, current_date - 10)$s$;
    execute $s$select public.automations_run()$s$;
  end if;
  -- project budget (M64): the agency's winter campaign, planned vs what was already spent
  if to_regclass('public.project_budget_lines') is not null then
    execute $s$insert into public.project_budget_lines(org_id, project_id, category, label, planned, sort)
      select p.org_id, p.id, v.c, v.l, v.a, v.s from public.projects p,
        (values ('media', 'תקציב מדיה — מטא וגוגל', 1500000, 1), ('crew', 'צלם ועורך', 600000, 2), ('set', 'סט לצילומי החורף', 250000, 3), ('printing', 'שילוט בחנויות', 400000, 4)) v(c, l, a, s)
       where p.title = 'קמפיין חורף — רשת צעד' and p.org_id = demo.org('gal-agency-demo')$s$;
  end if;
  -- departments, a subcontractor limited to one project, and recent shifts (M70)
  if to_regclass('public.org_departments') is not null then
    insert into public.org_departments(org_id, name, lead_id) values
      (print_org, 'ייצור', demo.uid('print_production')), (print_org, 'גרפיקה', demo.uid('print_designer')),
      (print_org, 'מכירות ושירות', demo.uid('print_sales')), (print_org, 'כספים', demo.uid('print_finance'));
    update public.memberships m set department_id = d.id from public.org_departments d
     where d.org_id = print_org and m.org_id = print_org and (
       (d.name = 'ייצור' and m.user_id = demo.uid('print_production')) or (d.name = 'גרפיקה' and m.user_id = demo.uid('print_designer'))
       or (d.name = 'מכירות ושירות' and m.user_id in (demo.uid('print_sales'), demo.uid('print_support'))) or (d.name = 'כספים' and m.user_id = demo.uid('print_finance')));
    -- Rami (content creator, his own business) films reels for one agency project as an outside subcontractor
    perform demo.member(agency, 'agency_owner', 'content_creator', 'external');
    update public.memberships set is_external = true where org_id = agency and user_id = demo.uid('content_creator');
    insert into public.project_members(project_id, user_id) values (p1, demo.uid('content_creator'));
    insert into public.tasks(org_id, project_id, title, status, priority, assignee_id, due_date, created_by) values
      (agency, p1, 'צילום 8 ריילס בחנויות', 'in_progress', 'high', demo.uid('content_creator'), current_date + 4, demo.uid('agency_owner'));
    insert into public.attendance(org_id, user_id, clock_in, clock_out) values
      (print_org, demo.uid('print_production'), date_trunc('day', now()) - interval '1 day' + interval '7 hours', date_trunc('day', now()) - interval '1 day' + interval '15 hours 30 minutes'),
      (print_org, demo.uid('print_production'), date_trunc('day', now()) - interval '2 days' + interval '7 hours', date_trunc('day', now()) - interval '2 days' + interval '16 hours'),
      (print_org, demo.uid('print_designer'), date_trunc('day', now()) - interval '1 day' + interval '9 hours', date_trunc('day', now()) - interval '1 day' + interval '17 hours');
  end if;
  -- today's automatic outdoor reminders (M49), as the daily scheduler would queue them
  if to_regprocedure('public.outdoor_reminders_run(date)') is not null then perform public.outdoor_reminders_run(current_date); end if;
  update demo.marker set seeded_at = now(), seed_runs = seed_runs + 1;
  return jsonb_build_object('organizations', (select count(*) from public.organizations), 'offerings', (select count(*) from public.offerings),
    'orders', (select count(*) from public.orders), 'quote_requests', (select count(*) from public.quote_requests),
    'tasks', (select count(*) from public.tasks), 'tickets', (select count(*) from public.support_tickets));
end $$;

-- ---------------------------------------------------------------- public entry points (demo database only)
create or replace function public.demo_reset() returns jsonb language plpgsql security definer set search_path = public, demo as $$
declare v_claims text := current_setting('request.jwt.claims', true); v_res jsonb;
begin
  if auth.uid() is null or not exists (select 1 from public.profiles where id = auth.uid() and email like '%@demo.tunnel.test') then
    raise exception 'forbidden';
  end if;
  perform demo.wipe();
  v_res := demo.seed();
  perform set_config('request.jwt.claims', v_claims, true);
  return v_res;
end $$;
revoke execute on function public.demo_reset() from public, anon;
grant execute on function public.demo_reset() to authenticated;

create or replace function public.demo_status() returns jsonb language sql stable security definer set search_path = public, demo as $$
  select jsonb_build_object('seeded_at', m.seeded_at, 'runs', m.seed_runs,
    'organizations', (select count(*) from public.organizations), 'orders', (select count(*) from public.orders),
    'offerings', (select count(*) from public.offerings where status = 'published'))
  from demo.marker m;
$$;
revoke execute on function public.demo_status() from public;
grant execute on function public.demo_status() to anon, authenticated;

notify pgrst, 'reload schema';
