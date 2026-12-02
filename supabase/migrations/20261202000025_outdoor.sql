-- M25: TUNNEL Outdoor (spec §16, Addendum 2 X12–X21).
-- Billboard and screen inventory per outdoor company, a real occupancy calendar that cannot double-book,
-- period pricing, multi-company campaigns that become regular marketplace orders (one per company,
-- 10% commission through the central engine), maintenance issues and reports.
-- Public and internal data are separate: the public view never exposes cost, landowner, permits or notes.

-- ---------------------------------------------------------------------------
-- Site types (new types can be added later without code: X12.4)
-- ---------------------------------------------------------------------------
create table public.outdoor_site_types (
  key text primary key check (key ~ '^[a-z][a-z0-9_]{1,30}$'),
  name_he text not null, name_ar text not null, name_en text not null,
  digital boolean not null default false,
  sort int not null default 100
);
insert into public.outdoor_site_types(key, name_he, name_ar, name_en, digital, sort) values
  ('billboard', 'שלט חוצות', 'لوحة إعلانية', 'Billboard', false, 10),
  ('digital_billboard', 'שלט דיגיטלי', 'لوحة رقمية', 'Digital billboard', true, 20),
  ('mega', 'שלט ענק', 'لوحة عملاقة', 'Mega billboard', false, 30),
  ('building_wrap', 'שילוט על בניין', 'إعلان على مبنى', 'Building wrap', false, 40),
  ('highway', 'שלט כביש מהיר', 'لوحة طريق سريع', 'Highway board', false, 50),
  ('bus_shelter', 'תחנת אוטובוס', 'محطة حافلات', 'Bus shelter', false, 60),
  ('street_pole', 'שלט עמוד רחוב', 'لافتة عمود شارع', 'Street pole', false, 70),
  ('mall_screen', 'מסך בקניון', 'شاشة في مجمع', 'Mall screen', true, 80),
  ('vehicle', 'פרסום על רכבים', 'إعلان على مركبات', 'Vehicle ads', false, 90);
alter table public.outdoor_site_types enable row level security;
create policy outdoor_types_read on public.outdoor_site_types for select to anon, authenticated using (true);
create policy outdoor_types_staff on public.outdoor_site_types for all to authenticated
  using (public.is_platform_staff(array['admin']::public.platform_role[]))
  with check (public.is_platform_staff(array['admin']::public.platform_role[]));

create type public.outdoor_site_status as enum ('draft', 'active', 'maintenance', 'retired');

create table public.outdoor_sites (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  code text not null check (code ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,23}$'),
  name text not null check (char_length(name) between 2 and 120),
  type_key text not null references public.outdoor_site_types(key),
  city text not null check (char_length(city) between 2 and 60),
  address text check (address is null or char_length(address) <= 200),
  lat numeric(9,6) check (lat is null or lat between 29 and 34),
  lng numeric(9,6) check (lng is null or lng between 34 and 36),
  facing text check (facing is null or char_length(facing) <= 80),      -- traffic direction / who sees it
  width_cm int check (width_cm is null or width_cm between 30 and 10000),
  height_cm int check (height_cm is null or height_cm between 30 and 10000),
  lit boolean not null default false,
  -- screens (DOOH): how many advertisers share the loop
  slots int not null default 1 check (slots between 1 and 60),
  slot_seconds int check (slot_seconds is null or slot_seconds between 5 and 120),
  hours text check (hours is null or char_length(hours) <= 60),
  -- pricing in agorot
  price_week int not null check (price_week between 100 and 100000000),
  price_month int check (price_month is null or price_month between 100 and 400000000),
  min_days int not null default 7 check (min_days between 1 and 365),
  print_fee int not null default 0 check (print_fee between 0 and 100000000),
  install_fee int not null default 0 check (install_fee between 0 and 100000000),
  images text[] not null default '{}' check (cardinality(images) <= 12),
  description text check (description is null or char_length(description) <= 2000),
  status public.outdoor_site_status not null default 'draft',
  listed boolean not null default true,                                  -- false: managed here, not offered on TUNNEL
  -- internal only (never in the public view)
  monthly_cost int not null default 0 check (monthly_cost >= 0),        -- rent to the landowner etc.
  landowner text check (landowner is null or char_length(landowner) <= 120),
  permit_until date,
  notes text check (notes is null or char_length(notes) <= 2000),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, code)
);
create index outdoor_sites_org on public.outdoor_sites(org_id, status);
create index outdoor_sites_city on public.outdoor_sites(city) where status = 'active' and listed;
create trigger outdoor_sites_touch before update on public.outdoor_sites for each row execute function public.touch_updated_at();

alter table public.outdoor_sites enable row level security;
create policy outdoor_sites_member_read on public.outdoor_sites for select to authenticated
  using (public.is_org_member(org_id) or public.is_platform_staff(array['admin','support','finance']::public.platform_role[]));
create policy outdoor_sites_manage_ins on public.outdoor_sites for insert to authenticated
  with check (public.has_org_permission(org_id, 'catalog.manage'));
create policy outdoor_sites_manage_upd on public.outdoor_sites for update to authenticated
  using (public.has_org_permission(org_id, 'catalog.manage')) with check (public.has_org_permission(org_id, 'catalog.manage'));
create policy outdoor_sites_manage_del on public.outdoor_sites for delete to authenticated
  using (public.has_org_permission(org_id, 'catalog.manage'));

/** What customers may see: active, listed sites of approved companies — no cost, landowner, permit or notes. */
create view public.outdoor_public_sites with (security_barrier) as
  select s.id, s.org_id, o.slug as vendor_slug, o.name as vendor_name, s.code, s.name, s.type_key, t.digital,
         s.city, s.address, s.lat, s.lng, s.facing, s.width_cm, s.height_cm, s.lit, s.slots, s.slot_seconds, s.hours,
         s.price_week, coalesce(s.price_month, round(s.price_week * 30.0 / 7)::int) as price_month, s.min_days,
         s.print_fee, s.install_fee, s.images, s.description
    from public.outdoor_sites s
    join public.organizations o on o.id = s.org_id
    join public.outdoor_site_types t on t.key = s.type_key
   where s.status = 'active' and s.listed and public.is_public_vendor(s.org_id);
grant select on public.outdoor_public_sites to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Occupancy: one calendar per site, double booking impossible (X16.1, X16.4, X16.5)
-- ---------------------------------------------------------------------------
create table public.outdoor_campaigns (
  id uuid primary key default gen_random_uuid(),
  buyer_org_id uuid not null references public.organizations(id) on delete cascade,
  buyer_user_id uuid not null references public.profiles(id),
  name text not null check (char_length(name) between 2 and 120),
  budget int check (budget is null or budget >= 0),
  note text check (note is null or char_length(note) <= 2000),
  starts date not null, ends date not null check (ends >= starts),
  created_at timestamptz not null default now()
);
create index outdoor_campaigns_buyer on public.outdoor_campaigns(buyer_org_id, created_at desc);
alter table public.outdoor_campaigns enable row level security;

alter table public.orders add column campaign_id uuid references public.outdoor_campaigns(id) on delete set null;
alter table public.orders drop constraint if exists orders_source_check;
alter table public.orders add constraint orders_source_check check (source in ('marketplace', 'quote', 'outdoor'));
alter table public.orders drop constraint if exists orders_fulfillment_check;
alter table public.orders add constraint orders_fulfillment_check check (fulfillment in ('pickup', 'shipping', 'digital', 'installation'));
create index orders_campaign on public.orders(campaign_id) where campaign_id is not null;

create policy outdoor_campaigns_read on public.outdoor_campaigns for select to authenticated
  using (buyer_user_id = auth.uid() or public.is_org_member(buyer_org_id)
         or exists (select 1 from public.orders o where o.campaign_id = outdoor_campaigns.id and public.is_org_member(o.vendor_org_id))
         or public.is_platform_staff(array['admin','support','finance']::public.platform_role[]));

create table public.outdoor_bookings (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.outdoor_sites(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  starts date not null, ends date not null check (ends >= starts and ends - starts <= 1100),
  kind text not null check (kind in ('campaign', 'manual', 'hold', 'block', 'maintenance')),
  status text not null default 'confirmed' check (status in ('held', 'confirmed', 'cancelled')),
  slots int not null default 1 check (slots between 1 and 60),
  order_id uuid references public.orders(id) on delete set null,
  campaign_id uuid references public.outdoor_campaigns(id) on delete set null,
  client_name text check (client_name is null or char_length(client_name) <= 120),   -- internal
  note text check (note is null or char_length(note) <= 500),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create index outdoor_bookings_site on public.outdoor_bookings(site_id, starts, ends) where status <> 'cancelled';
create index outdoor_bookings_order on public.outdoor_bookings(order_id) where order_id is not null;
alter table public.outdoor_bookings enable row level security;
create policy outdoor_bookings_member_read on public.outdoor_bookings for select to authenticated
  using (public.is_org_member(org_id) or public.is_platform_staff(array['admin','support','finance']::public.platform_role[]));

/** Before every booking write: lock the site, then make sure the dates still fit (screens share `slots`). */
create or replace function public.outdoor_booking_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_site public.outdoor_sites; v_used int;
begin
  select * into v_site from public.outdoor_sites where id = new.site_id;
  if v_site.id is null then raise exception 'site not found'; end if;
  new.org_id := v_site.org_id;
  if new.status = 'cancelled' then return new; end if;
  -- a block or maintenance takes the whole site; a static board has one slot
  if new.kind in ('block', 'maintenance') or v_site.slots = 1 then new.slots := v_site.slots; end if;
  perform pg_advisory_xact_lock(hashtextextended('outdoor:' || new.site_id::text, 0));
  select coalesce(max(used), 0) into v_used from (
    select d, sum(b.slots) as used
      from generate_series(new.starts, new.ends, interval '1 day') d
      join public.outdoor_bookings b on b.site_id = new.site_id and b.status <> 'cancelled' and b.id <> new.id
                                    and d::date between b.starts and b.ends
     group by d) x;
  if v_used + new.slots > v_site.slots then raise exception 'site unavailable for these dates' using errcode = 'P0001'; end if;
  return new;
end; $$;
create trigger outdoor_bookings_guard before insert or update on public.outdoor_bookings
  for each row execute function public.outdoor_booking_guard();

/** Day-by-day free slots for public calendars (no client names). Max 400 days. */
create or replace function public.outdoor_calendar(p_site uuid, p_from date, p_days int)
returns table (day date, free int, total int) language sql stable security definer set search_path = public as $$
  select d::date, greatest(s.slots - coalesce(sum(b.slots) filter (where b.id is not null), 0), 0)::int, s.slots
    from public.outdoor_sites s
    cross join generate_series(p_from, p_from + least(greatest(p_days, 1), 400) - 1, interval '1 day') d
    left join public.outdoor_bookings b on b.site_id = s.id and b.status <> 'cancelled' and d::date between b.starts and b.ends
   where s.id = p_site and (public.is_org_member(s.org_id) or exists (select 1 from public.outdoor_public_sites p where p.id = s.id))
   group by d, s.slots order by d;
$$;

/** Which of these sites are fully free for the whole period (map filter "available"). */
create or replace function public.outdoor_free_sites(p_sites uuid[], p_from date, p_to date)
returns table (site_id uuid, free boolean) language sql stable security definer set search_path = public as $$
  select s.id, not exists (
      select 1 from generate_series(p_from, p_to, interval '1 day') d
       where (select coalesce(sum(b.slots), 0) from public.outdoor_bookings b
               where b.site_id = s.id and b.status <> 'cancelled' and d::date between b.starts and b.ends) >= s.slots)
    from public.outdoor_sites s
   where s.id = any(p_sites) and p_to >= p_from and p_to - p_from <= 400
     and (public.is_org_member(s.org_id) or exists (select 1 from public.outdoor_public_sites p where p.id = s.id));
$$;

-- ---------------------------------------------------------------------------
-- Pricing by period (X16.6–X16.7): months at the monthly price, the rest in weeks; production fees apart
-- ---------------------------------------------------------------------------
create or replace function public.outdoor_quote(p_site uuid, p_starts date, p_ends date, p_print boolean, p_install boolean)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s public.outdoor_sites; v_days int; v_months int; v_weeks int; v_month int; v_space int; v_lines jsonb := '[]';
begin
  select * into s from public.outdoor_sites where id = p_site;
  if s.id is null or not (public.is_org_member(s.org_id) or exists (select 1 from public.outdoor_public_sites p where p.id = s.id)) then
    return jsonb_build_object('ok', false, 'error', 'unavailable');
  end if;
  if p_starts is null or p_ends is null or p_ends < p_starts then return jsonb_build_object('ok', false, 'error', 'dates'); end if;
  if p_starts < current_date then return jsonb_build_object('ok', false, 'error', 'past'); end if;
  v_days := p_ends - p_starts + 1;
  if v_days < s.min_days then return jsonb_build_object('ok', false, 'error', 'min_days', 'min_days', s.min_days); end if;
  v_month := coalesce(s.price_month, round(s.price_week * 30.0 / 7)::int);
  v_months := v_days / 30;
  v_weeks := ceil((v_days - v_months * 30) / 7.0)::int;
  v_space := v_months * v_month + v_weeks * s.price_week;
  if v_months > 0 then v_lines := v_lines || jsonb_build_object('key', 'months', 'qty', v_months, 'unit', v_month, 'amount', v_months * v_month); end if;
  if v_weeks > 0 then v_lines := v_lines || jsonb_build_object('key', 'weeks', 'qty', v_weeks, 'unit', s.price_week, 'amount', v_weeks * s.price_week); end if;
  if p_print and s.print_fee > 0 then v_lines := v_lines || jsonb_build_object('key', 'print', 'amount', s.print_fee); end if;
  if p_install and s.install_fee > 0 then v_lines := v_lines || jsonb_build_object('key', 'install', 'amount', s.install_fee); end if;
  return jsonb_build_object('ok', true, 'days', v_days, 'space', v_space,
    'total', v_space + case when p_print then s.print_fee else 0 end + case when p_install then s.install_fee else 0 end,
    'lines', v_lines);
end; $$;

-- ---------------------------------------------------------------------------
-- Campaign → one order per company (X15.4, X17.1–X17.2). Sites are held until the company answers.
-- ---------------------------------------------------------------------------
create or replace function public.submit_outdoor_campaign(p_buyer_org uuid, p_name text, p_budget int, p_note text, p_items jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_camp uuid; it jsonb; s record; q jsonb; v_vendor uuid; v_order uuid; v_sub int; v_comm numeric; v_bps int; v_exempt boolean;
  v_cat uuid; v_from date; v_to date; v_n int := 0;
begin
  if auth.uid() is null then raise exception 'auth required'; end if;
  if not public.has_org_permission(p_buyer_org, 'orders.purchase') then raise exception 'forbidden'; end if;
  if not exists (select 1 from public.feature_flags where key = 'marketplace.orders' and enabled) then raise exception 'ordering is not open'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'campaign is empty'; end if;
  if jsonb_array_length(p_items) > 100 then raise exception 'too many sites'; end if;
  select min((x->>'starts')::date), max((x->>'ends')::date) into v_from, v_to from jsonb_array_elements(p_items) x;
  select id into v_cat from public.categories where slug = 'billboards';
  if v_cat is null then select id into v_cat from public.categories where slug = 'signage'; end if;
  insert into public.outdoor_campaigns(buyer_org_id, buyer_user_id, name, budget, note, starts, ends)
  values (p_buyer_org, auth.uid(), trim(p_name), p_budget, nullif(trim(p_note), ''), v_from, v_to) returning id into v_camp;

  for v_vendor in
    select distinct p.org_id from jsonb_array_elements(p_items) x join public.outdoor_public_sites p on p.id = (x->>'site_id')::uuid
  loop
    if v_vendor = p_buyer_org then raise exception 'cannot order from your own workspace'; end if;
    select vat_exempt into v_exempt from public.organizations where id = v_vendor;
    insert into public.orders(buyer_org_id, buyer_user_id, vendor_org_id, source, fulfillment, buyer_note, subtotal, shipping,
                              vat_exempt, vat, total, commission_bps, commission, lead_days, campaign_id)
    values (p_buyer_org, auth.uid(), v_vendor, 'outdoor', 'installation', nullif(trim(p_note), ''), 0, 0, v_exempt, 0, 0, 0, 0, 1, v_camp)
    returning id into v_order;
    v_sub := 0; v_comm := 0;
    v_bps := coalesce(public.resolve_commission_bps(v_vendor, v_cat), 0);
    for it in select x from jsonb_array_elements(p_items) x join public.outdoor_public_sites p on p.id = (x->>'site_id')::uuid where p.org_id = v_vendor loop
      select * into s from public.outdoor_public_sites where id = (it->>'site_id')::uuid;
      q := public.outdoor_quote(s.id, (it->>'starts')::date, (it->>'ends')::date, coalesce((it->>'print')::boolean, false), coalesce((it->>'install')::boolean, false));
      if not (q->>'ok')::boolean then raise exception 'site % cannot be booked: %', s.code, q->>'error'; end if;
      -- holds the dates now (the guard refuses taken dates); confirmed when the company accepts
      insert into public.outdoor_bookings(site_id, org_id, starts, ends, kind, status, order_id, campaign_id, created_by)
      values (s.id, s.org_id, (it->>'starts')::date, (it->>'ends')::date, 'campaign', 'held', v_order, v_camp, auth.uid());
      insert into public.order_items(order_id, offering_id, category_id, title, selection, brief, price, price_lines, lead_days)
      values (v_order, null, v_cat, s.name,
              jsonb_build_object('outdoor', true, 'site_id', s.id, 'code', s.code, 'city', s.city, 'type', s.type_key,
                                 'starts', it->>'starts', 'ends', it->>'ends', 'days', q->'days',
                                 'print', coalesce((it->>'print')::boolean, false), 'install', coalesce((it->>'install')::boolean, false)),
              '{}', (q->>'total')::int, q->'lines', 1);
      v_sub := v_sub + (q->>'total')::int;
      v_comm := v_comm + (q->>'total')::numeric * v_bps / 10000;
      v_n := v_n + 1;
    end loop;
    update public.orders set subtotal = v_sub,
      vat = case when v_exempt then 0 else round(v_sub * 0.18) end,
      total = v_sub + case when v_exempt then 0 else round(v_sub * 0.18) end,
      commission = round(v_comm), commission_bps = v_bps
     where id = v_order;
    insert into public.order_events(order_id, actor_id, to_status) values (v_order, auth.uid(), 'pending_vendor');
  end loop;
  if v_n <> jsonb_array_length(p_items) then raise exception 'some sites are not available on TUNNEL'; end if;
  perform public.log_audit(p_buyer_org, 'outdoor.campaign', 'outdoor_campaign', v_camp::text, jsonb_build_object('sites', v_n));
  return v_camp;
end; $$;

/** Order decisions move the calendar: accepted → confirmed, declined/cancelled → released. */
create or replace function public.outdoor_order_sync()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status then
    if new.status = 'accepted' then
      update public.outdoor_bookings set status = 'confirmed' where order_id = new.id and status = 'held';
    elsif new.status in ('declined', 'cancelled') then
      update public.outdoor_bookings set status = 'cancelled' where order_id = new.id and status <> 'cancelled';
    end if;
  end if;
  return new;
end; $$;
create trigger orders_outdoor_sync after update of status on public.orders
  for each row when (new.source = 'outdoor') execute function public.outdoor_order_sync();

-- ---------------------------------------------------------------------------
-- Company tools: manual bookings and blocks, bulk prices, import (X13.2, X13.6, X16.3)
-- ---------------------------------------------------------------------------
create or replace function public.outdoor_add_booking(p_sites uuid[], p_starts date, p_ends date, p_kind text, p_client text, p_note text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_ok uuid[] := '{}'; v_bad text[] := '{}'; v_code text;
begin
  if p_kind not in ('manual', 'hold', 'block', 'maintenance') then raise exception 'invalid kind'; end if;
  if coalesce(cardinality(p_sites), 0) = 0 or cardinality(p_sites) > 500 then raise exception 'choose sites'; end if;
  foreach v_id in array p_sites loop
    select code into v_code from public.outdoor_sites where id = v_id and public.has_org_permission(org_id, 'catalog.manage');
    if v_code is null then raise exception 'forbidden'; end if;
    begin
      insert into public.outdoor_bookings(site_id, org_id, starts, ends, kind, status, client_name, note, created_by)
      select v_id, org_id, p_starts, p_ends, p_kind, case when p_kind = 'hold' then 'held' else 'confirmed' end,
             nullif(trim(p_client), ''), nullif(trim(p_note), ''), auth.uid()
        from public.outdoor_sites where id = v_id;
      v_ok := v_ok || v_id;
    exception when sqlstate 'P0001' then v_bad := v_bad || v_code;
    end;
  end loop;
  return jsonb_build_object('added', cardinality(v_ok), 'taken', to_jsonb(v_bad));
end; $$;

create or replace function public.outdoor_cancel_booking(p_booking uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.outdoor_bookings set status = 'cancelled'
   where id = p_booking and order_id is null and public.has_org_permission(org_id, 'catalog.manage');
  if not found then raise exception 'forbidden'; end if;
end; $$;

create or replace function public.outdoor_bulk_update(p_sites uuid[], p_percent numeric, p_set_week int, p_listed boolean, p_status public.outdoor_site_status)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if exists (select 1 from public.outdoor_sites where id = any(p_sites) and not public.has_org_permission(org_id, 'catalog.manage')) then
    raise exception 'forbidden';
  end if;
  if p_percent is not null and (p_percent < -90 or p_percent > 300) then raise exception 'invalid percent'; end if;
  update public.outdoor_sites set
    price_week = case when p_set_week is not null then p_set_week
                      when p_percent is not null then greatest(100, round(price_week * (1 + p_percent / 100))::int) else price_week end,
    price_month = case when p_percent is not null and price_month is not null then greatest(100, round(price_month * (1 + p_percent / 100))::int)
                       when p_set_week is not null then null else price_month end,
    listed = coalesce(p_listed, listed),
    status = coalesce(p_status, status)
   where id = any(p_sites);
  get diagnostics n = row_count;
  return n;
end; $$;

/** Import rows (parsed from Excel/CSV in the app): insert new codes, update existing ones. All or nothing per row. */
create or replace function public.outdoor_import(p_org uuid, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb; i int := 0; v_ins int := 0; v_upd int := 0; v_err jsonb := '[]'; v_exists boolean;
begin
  if not public.has_org_permission(p_org, 'catalog.manage') then raise exception 'forbidden'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 5000 then raise exception 'invalid rows'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    i := i + 1;
    begin
      v_exists := exists (select 1 from public.outdoor_sites where org_id = p_org and code = r->>'code');
      insert into public.outdoor_sites(org_id, code, name, type_key, city, address, lat, lng, facing, width_cm, height_cm, lit,
        slots, price_week, price_month, min_days, print_fee, install_fee, status, listed, monthly_cost, landowner, created_by)
      values (p_org, r->>'code', r->>'name', coalesce(nullif(r->>'type', ''), 'billboard'), r->>'city', nullif(r->>'address', ''),
        nullif(r->>'lat', '')::numeric, nullif(r->>'lng', '')::numeric, nullif(r->>'facing', ''),
        nullif(r->>'width_cm', '')::int, nullif(r->>'height_cm', '')::int, coalesce(nullif(r->>'lit', '')::boolean, false),
        coalesce(nullif(r->>'slots', '')::int, 1), (r->>'price_week')::int, nullif(r->>'price_month', '')::int,
        coalesce(nullif(r->>'min_days', '')::int, 7), coalesce(nullif(r->>'print_fee', '')::int, 0), coalesce(nullif(r->>'install_fee', '')::int, 0),
        coalesce(nullif(r->>'status', '')::public.outdoor_site_status, 'draft'), coalesce(nullif(r->>'listed', '')::boolean, true),
        coalesce(nullif(r->>'monthly_cost', '')::int, 0), nullif(r->>'landowner', ''), auth.uid())
      on conflict (org_id, code) do update set name = excluded.name, type_key = excluded.type_key, city = excluded.city,
        address = excluded.address, lat = excluded.lat, lng = excluded.lng, facing = excluded.facing, width_cm = excluded.width_cm,
        height_cm = excluded.height_cm, lit = excluded.lit, slots = excluded.slots, price_week = excluded.price_week,
        price_month = excluded.price_month, min_days = excluded.min_days, print_fee = excluded.print_fee, install_fee = excluded.install_fee,
        status = excluded.status, listed = excluded.listed, monthly_cost = excluded.monthly_cost, landowner = excluded.landowner;
      if v_exists then v_upd := v_upd + 1; else v_ins := v_ins + 1; end if;
    exception when others then
      v_err := v_err || jsonb_build_object('row', i, 'code', r->>'code', 'error', left(sqlerrm, 160));
    end;
  end loop;
  return jsonb_build_object('inserted', v_ins, 'updated', v_upd, 'errors', v_err);
end; $$;

-- ---------------------------------------------------------------------------
-- Maintenance and faults (X19.10, X20)
-- ---------------------------------------------------------------------------
create table public.outdoor_issues (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  site_id uuid not null references public.outdoor_sites(id) on delete cascade,
  kind text not null check (kind in ('damage', 'lighting', 'screen', 'cleaning', 'permit', 'other')),
  title text not null check (char_length(title) between 2 and 140),
  note text check (note is null or char_length(note) <= 2000),
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved')),
  assignee_id uuid references public.profiles(id),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index outdoor_issues_org on public.outdoor_issues(org_id, status);
alter table public.outdoor_issues enable row level security;
create policy outdoor_issues_read on public.outdoor_issues for select to authenticated using (public.is_org_member(org_id));
create policy outdoor_issues_insert on public.outdoor_issues for insert to authenticated
  with check (public.is_org_member(org_id) and created_by = auth.uid()
              and exists (select 1 from public.outdoor_sites s where s.id = site_id and s.org_id = outdoor_issues.org_id));
create policy outdoor_issues_update on public.outdoor_issues for update to authenticated
  using (public.has_org_permission(org_id, 'catalog.manage') or assignee_id = auth.uid())
  with check (public.is_org_member(org_id));

-- grants
revoke execute on function public.outdoor_calendar(uuid, date, int) from public;
revoke execute on function public.outdoor_free_sites(uuid[], date, date) from public;
revoke execute on function public.outdoor_quote(uuid, date, date, boolean, boolean) from public;
revoke execute on function public.submit_outdoor_campaign(uuid, text, int, text, jsonb) from public, anon;
revoke execute on function public.outdoor_add_booking(uuid[], date, date, text, text, text) from public, anon;
revoke execute on function public.outdoor_cancel_booking(uuid) from public, anon;
revoke execute on function public.outdoor_bulk_update(uuid[], numeric, int, boolean, public.outdoor_site_status) from public, anon;
revoke execute on function public.outdoor_import(uuid, jsonb) from public, anon;
revoke execute on function public.outdoor_booking_guard() from public, anon, authenticated;
revoke execute on function public.outdoor_order_sync() from public, anon, authenticated;
grant execute on function public.outdoor_calendar(uuid, date, int) to anon, authenticated;
grant execute on function public.outdoor_free_sites(uuid[], date, date) to anon, authenticated;
grant execute on function public.outdoor_quote(uuid, date, date, boolean, boolean) to anon, authenticated;
grant execute on function public.submit_outdoor_campaign(uuid, text, int, text, jsonb) to authenticated;
grant execute on function public.outdoor_add_booking(uuid[], date, date, text, text, text) to authenticated;
grant execute on function public.outdoor_cancel_booking(uuid) to authenticated;
grant execute on function public.outdoor_bulk_update(uuid[], numeric, int, boolean, public.outdoor_site_status) to authenticated;
grant execute on function public.outdoor_import(uuid, jsonb) to authenticated;
