-- M59 — Repeat-order reminders (Y6.4).
-- A business sets, per product, after how many days customers usually order again (e.g. business cards: 180).
-- The business sees who is due (only its own customers, from its own orders). Customers who agreed to marketing
-- messages get one reminder per due date; nobody else is emailed.

alter table public.offerings add column if not exists reorder_days int check (reorder_days is null or reorder_days between 14 and 730);

insert into public.email_templates(key, category, audience, essential, marketing, sender, topic, variables, sort) values
  ('mkt.reorder', 'marketing', 'customer', false, true, 'marketing', 'marketing', array['product', 'vendor_name']::text[], 300)
on conflict (key) do nothing;
insert into public.email_template_versions(template_key, locale, version, subject, preheader, heading, body, cta_label, cta_path, source) values
  ('mkt.reorder', 'he', 1, 'הגיע הזמן להזמין שוב {{product}}?', '{{vendor_name}} — הזמנה חוזרת בכמה לחיצות', 'להזמין שוב?', 'עבר זמן מאז שהזמנתם {{product}} מ-{{vendor_name}}. אפשר להזמין שוב עם אותן הגדרות.', 'להזמנה', null, 'default'),
  ('mkt.reorder', 'ar', 1, 'هل حان وقت طلب {{product}} مجددًا؟', '{{vendor_name}} — طلب متكرر بنقرات', 'نطلب مجددًا؟', 'مر وقت منذ طلبت {{product}} من {{vendor_name}}. يمكنك الطلب مجددًا بنفس الإعدادات.', 'للطلب', null, 'default'),
  ('mkt.reorder', 'en', 1, 'Time to reorder {{product}}?', '{{vendor_name}} — reorder in a few taps', 'Order again?', 'It has been a while since you ordered {{product}} from {{vendor_name}}. You can order again with the same settings.', 'Order again', null, 'default')
on conflict do nothing;

create table if not exists public.reorder_reminders (
  user_id uuid not null references public.profiles(id) on delete cascade,
  offering_id uuid not null references public.offerings(id) on delete cascade,
  last_order_at timestamptz not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, offering_id, last_order_at)
);
alter table public.reorder_reminders enable row level security;

/** Customers of this business due to reorder a product (last finished order + the product's reorder days ≤ now + 14 days). */
create or replace function public.store_reorder_due(p_org uuid)
returns table(offering_id uuid, product text, customer text, last_order_at timestamptz, due_at timestamptz)
language sql stable security definer set search_path = public as $$
  with last as (
    select i.offering_id, o.buyer_user_id, o.buyer_org_id, max(o.created_at) as at
      from public.orders o join public.order_items i on i.order_id = o.id
     where o.vendor_org_id = p_org and o.status in ('delivered', 'completed')
     group by 1, 2, 3)
  select f.id, f.title, coalesce(b.name, p.full_name, p.email::text), l.at, l.at + make_interval(days => f.reorder_days)
    from last l join public.offerings f on f.id = l.offering_id and f.reorder_days is not null
    left join public.organizations b on b.id = l.buyer_org_id
    left join public.profiles p on p.id = l.buyer_user_id
   where l.at + make_interval(days => f.reorder_days) <= now() + interval '14 days'
     and public.has_org_permission(p_org, 'orders.view')
   order by 5
$$;

/** Daily: email (marketing consent only) customers whose reorder date arrived; once per last order. */
create or replace function public.reorder_reminders_run(p_now timestamptz default now())
returns int language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in
    select o.buyer_user_id as u, f.id as off, f.title, f.slug, v.name as vendor, v.slug as vslug, max(o.created_at) as at, f.reorder_days
      from public.orders o join public.order_items i on i.order_id = o.id
      join public.offerings f on f.id = i.offering_id and f.reorder_days is not null and f.status = 'published'
      join public.organizations v on v.id = o.vendor_org_id
     where o.status in ('delivered', 'completed') and o.buyer_user_id is not null
     group by 1, 2, 3, 4, 5, 6, 8
  loop
    continue when r.at + make_interval(days => r.reorder_days) > p_now or r.at + make_interval(days => r.reorder_days) < p_now - interval '30 days';
    continue when exists (select 1 from public.reorder_reminders x where x.user_id = r.u and x.offering_id = r.off and x.last_order_at = r.at);
    continue when not coalesce((select consent from public.marketing_consents where user_id = r.u), false);
    perform public.email_enqueue('mkt.reorder', r.u, jsonb_build_object('product', r.title, 'vendor_name', r.vendor, 'link', '/v/' || r.vslug || '/' || r.slug),
      'reorder:' || r.u || ':' || r.off || ':' || extract(epoch from r.at)::bigint, null, null);
    insert into public.reorder_reminders(user_id, offering_id, last_order_at, sent_at) values (r.u, r.off, r.at, p_now) on conflict do nothing;
    n := n + 1;
  end loop;
  return n;
end $$;

do $x$ begin
  if to_regclass('cron.job') is null then return; end if;
  perform cron.unschedule(jobid) from cron.job where jobname = 'tunnel-reorder-reminders';
  perform cron.schedule('tunnel-reorder-reminders', '23 8 * * *', 'select public.reorder_reminders_run()');
end $x$;

revoke execute on function public.reorder_reminders_run(timestamptz) from public, anon, authenticated;
revoke execute on function public.store_reorder_due(uuid) from public, anon;
grant execute on function public.store_reorder_due(uuid) to authenticated;
notify pgrst, 'reload schema';
