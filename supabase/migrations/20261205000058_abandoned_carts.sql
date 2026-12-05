-- M58 — Abandoned carts (Y6.5).
-- A customer whose cart has waited more than a day gets one reminder (in-app, and by email once sending is on),
-- respecting their "cart" notification preference. A new item resets it; nothing is sent twice for the same cart.
-- Businesses see how many open carts hold their products — counts only, never who.

create table if not exists public.cart_reminders (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  cart_at timestamptz not null,          -- the newest item at the time of the reminder
  items int not null,
  sent_at timestamptz not null default now()
);
alter table public.cart_reminders enable row level security;
create policy cart_reminders_own on public.cart_reminders for select to authenticated using (user_id = auth.uid());

/** Daily: remind people whose cart has been idle for 24 hours (and is less than 14 days old). Returns how many were reminded. */
create or replace function public.cart_reminders_run(p_now timestamptz default now())
returns int language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in
    select c.user_id, max(c.created_at) as newest, count(*)::int as items
      from public.cart_items c join public.offerings f on f.id = c.offering_id and f.status = 'published'
     group by c.user_id
    having max(c.created_at) < p_now - interval '24 hours' and max(c.created_at) > p_now - interval '14 days'
  loop
    if exists (select 1 from public.cart_reminders x where x.user_id = r.user_id and x.cart_at >= r.newest) then continue; end if;
    perform public.email_enqueue('order.cart_abandoned', r.user_id,
      jsonb_build_object('items_count', r.items, 'link', '/cart'),
      'cart:' || r.user_id || ':' || extract(epoch from r.newest)::bigint, null, null);
    insert into public.cart_reminders(user_id, cart_at, items, sent_at) values (r.user_id, r.newest, r.items, p_now)
    on conflict (user_id) do update set cart_at = excluded.cart_at, items = excluded.items, sent_at = excluded.sent_at;
    n := n + 1;
  end loop;
  return n;
end $$;

/** For the business: its products waiting in carts for more than a day — how many carts and pieces, no customer details. */
create or replace function public.store_open_carts(p_org uuid)
returns table(offering_id uuid, title text, carts int, oldest timestamptz)
language sql stable security definer set search_path = public as $$
  select f.id, f.title, count(distinct c.user_id)::int, min(c.created_at)
    from public.cart_items c join public.offerings f on f.id = c.offering_id
   where f.org_id = p_org and c.created_at < now() - interval '24 hours'
     and (public.has_org_permission(p_org, 'catalog.manage') or public.has_org_permission(p_org, 'orders.view'))
   group by f.id, f.title
   order by 3 desc, 4
$$;

do $x$ begin
  if to_regclass('cron.job') is null then return; end if;
  perform cron.unschedule(jobid) from cron.job where jobname = 'tunnel-cart-reminders';
  perform cron.schedule('tunnel-cart-reminders', '17 8 * * *', 'select public.cart_reminders_run()');
end $x$;

revoke execute on function public.cart_reminders_run(timestamptz) from public, anon, authenticated;
revoke execute on function public.store_open_carts(uuid) from public, anon;
grant execute on function public.store_open_carts(uuid) to authenticated;
grant select on public.cart_reminders to authenticated;
notify pgrst, 'reload schema';
