-- M49: automatic outdoor reminders (X21.1) that each outdoor company can switch on or off and time (X21.2).
-- Once a day the database queues, through the email center (which still sends nothing until a provider is connected
-- and sending is switched on; the demo never mails real people):
--   customer  · artwork reminder — the campaign starts within N days and no file was uploaded to the order yet
--   customer  · starts soon      — the campaign starts within N days
--   customer  · ends soon        — the campaign ends within N days (with the days left), inviting an extension
--   business  · late installation — the start date passed and the order isn't installed yet
-- Each reminder goes once per order (dedupe key). Only accepted orders that are still running are considered.

create table public.outdoor_reminder_settings (
  org_id uuid primary key references public.organizations(id) on delete cascade,
  enabled boolean not null default true,
  artwork_days int not null default 7 check (artwork_days between 1 and 30),
  starts_days int not null default 3 check (starts_days between 1 and 30),
  ends_days int not null default 14 check (ends_days between 1 and 60),
  late_install boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.outdoor_reminder_settings enable row level security;
create policy outdoor_reminders_read on public.outdoor_reminder_settings for select to authenticated using (public.is_org_member(org_id));

create or replace function public.set_outdoor_reminders(p_org uuid, p_enabled boolean, p_artwork int, p_starts int, p_ends int, p_late boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_org_permission(p_org, 'catalog.manage') then raise exception 'forbidden'; end if;
  if p_artwork not between 1 and 30 or p_starts not between 1 and 30 or p_ends not between 1 and 60 then raise exception 'invalid days'; end if;
  insert into public.outdoor_reminder_settings(org_id, enabled, artwork_days, starts_days, ends_days, late_install, updated_at)
  values (p_org, p_enabled, p_artwork, p_starts, p_ends, p_late, now())
  on conflict (org_id) do update set enabled = excluded.enabled, artwork_days = excluded.artwork_days, starts_days = excluded.starts_days,
    ends_days = excluded.ends_days, late_install = excluded.late_install, updated_at = now();
end; $$;

/** Queue today's reminders. Returns how many were queued. p_today exists for tests. */
create or replace function public.outdoor_reminders_run(p_today date default current_date)
returns int language plpgsql security definer set search_path = public as $$
declare r record; n int := 0; v uuid; v_payload jsonb; v_slug text;
begin
  for r in
    select o.id, o.number, o.status, o.buyer_user_id, o.buyer_org_id, o.vendor_org_id,
           min(b.starts) as starts, max(b.ends) as ends, max(c.name) as campaign_name, max(vo.name) as vendor_name,
           coalesce(s.enabled, true) as enabled, coalesce(s.artwork_days, 7) as artwork_days, coalesce(s.starts_days, 3) as starts_days,
           coalesce(s.ends_days, 14) as ends_days, coalesce(s.late_install, true) as late_install
    from public.orders o
    join public.outdoor_bookings b on b.order_id = o.id and b.status <> 'cancelled'
    left join public.outdoor_campaigns c on c.id = b.campaign_id
    join public.organizations vo on vo.id = o.vendor_org_id
    left join public.outdoor_reminder_settings s on s.org_id = o.vendor_org_id
    where o.source = 'outdoor' and o.status in ('accepted', 'in_production', 'ready', 'delivered')
    group by o.id, s.org_id, s.enabled, s.artwork_days, s.starts_days, s.ends_days, s.late_install
  loop
    continue when not r.enabled or r.ends < p_today;
    v_payload := jsonb_build_object('order_id', r.id, 'order_number', r.number, 'vendor_name', r.vendor_name,
      'campaign_name', coalesce(r.campaign_name, r.number), 'starts', to_char(r.starts, 'DD.MM.YYYY'), 'ends', to_char(r.ends, 'DD.MM.YYYY'),
      'link', '/orders/' || r.id);
    -- artwork: starts soon and the customer hasn't uploaded a file to the order
    if r.starts > p_today and r.starts - p_today <= r.artwork_days and r.status in ('accepted', 'in_production')
       and not exists (select 1 from public.file_assets f where f.entity_type = 'order' and f.entity_id = r.id and f.org_id = r.buyer_org_id) then
      v := public.email_enqueue('outdoor.artwork_reminder', r.buyer_user_id,
             v_payload || jsonb_build_object('deadline', to_char(greatest(p_today, r.starts - 2), 'DD.MM.YYYY')),
             'outdoor.artwork_reminder:' || r.id, r.buyer_org_id);
      if v is not null then n := n + 1; end if;
    end if;
    if r.starts >= p_today and r.starts - p_today <= r.starts_days then
      v := public.email_enqueue('outdoor.starts_soon', r.buyer_user_id, v_payload, 'outdoor.starts_soon:' || r.id, r.buyer_org_id);
      if v is not null then n := n + 1; end if;
    end if;
    if r.ends >= p_today and r.ends - p_today <= r.ends_days and r.starts < p_today then
      v := public.email_enqueue('outdoor.ends_soon', r.buyer_user_id, v_payload || jsonb_build_object('days_left', r.ends - p_today),
             'outdoor.ends_soon:' || r.id, r.buyer_org_id);
      if v is not null then n := n + 1; end if;
    end if;
    if r.late_install and r.starts < p_today and r.status in ('accepted', 'in_production') then
      select slug into v_slug from public.organizations where id = r.vendor_org_id;
      n := n + coalesce(public.email_enqueue_org('business.late_alert', r.vendor_org_id, 'orders.manage',
             v_payload || jsonb_build_object('link', '/app/' || v_slug || '/orders/' || r.id), 'outdoor.late_install:' || r.id), 0);
    end if;
  end loop;
  return n;
end; $$;

-- every morning (only where pg_cron exists)
do $x$ begin
  if to_regclass('cron.job') is null then return; end if;
  perform cron.unschedule(jobid) from cron.job where jobname = 'tunnel-outdoor-reminders';
  perform cron.schedule('tunnel-outdoor-reminders', '7 5 * * *', 'select public.outdoor_reminders_run()');
end $x$;

revoke execute on function public.outdoor_reminders_run(date), public.set_outdoor_reminders(uuid, boolean, int, int, int, boolean) from public, anon;
revoke execute on function public.outdoor_reminders_run(date) from authenticated;
grant execute on function public.set_outdoor_reminders(uuid, boolean, int, int, int, boolean) to authenticated;
grant select on public.outdoor_reminder_settings to authenticated;
