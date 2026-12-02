-- M26: TUNNEL Outdoor, complete (Addendum 2 X16–X21 and the 03.12 request).
-- Pricing rules (seasons, holidays, length of booking, number of sites), proposals with alternatives,
-- installation photos reviewed before the customer sees them, landowners, contracts, permits and rent schedule,
-- and the groundwork for digital-screen systems (nothing is shown as connected or verified until it really is).

-- ---------------------------------------------------------------------------
-- 1. Pricing rules
-- ---------------------------------------------------------------------------
create table public.outdoor_price_rules (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  kind text not null check (kind in ('season', 'holiday', 'duration', 'volume')),
  percent numeric(6,2) not null check (percent between -90 and 300 and percent <> 0),
  starts date, ends date,                              -- season / holiday
  min_days int check (min_days is null or min_days between 2 and 1100),   -- duration
  min_sites int check (min_sites is null or min_sites between 2 and 500), -- volume
  city text check (city is null or char_length(city) <= 60),
  type_key text references public.outdoor_site_types(key),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check ((kind in ('season', 'holiday') and starts is not null and ends is not null and ends >= starts and min_days is null and min_sites is null)
      or (kind = 'duration' and min_days is not null and starts is null and min_sites is null)
      or (kind = 'volume' and min_sites is not null and starts is null and min_days is null))
);
create index outdoor_price_rules_org on public.outdoor_price_rules(org_id) where active;
alter table public.outdoor_price_rules enable row level security;
create policy outdoor_rules_member on public.outdoor_price_rules for select to authenticated using (public.is_org_member(org_id));
create policy outdoor_rules_manage on public.outdoor_price_rules for all to authenticated
  using (public.has_org_permission(org_id, 'catalog.manage')) with check (public.has_org_permission(org_id, 'catalog.manage'));

/** Customers see the rules that shape a price (transparency); only active rules of public companies. */
create view public.outdoor_public_rules with (security_barrier) as
  select r.id, r.org_id, r.name, r.kind, r.percent, r.starts, r.ends, r.min_days, r.min_sites, r.city, r.type_key
    from public.outdoor_price_rules r where r.active and public.is_public_vendor(r.org_id);
grant select on public.outdoor_public_rules to anon, authenticated;

/**
 * Price of one site for a period. Same algorithm in src/lib/domain/outdoor.ts (estimate):
 * space = full 30-day months × monthly price + started weeks × weekly price;
 * + the best length-of-booking rule, + every season/holiday rule in proportion to the overlapping days,
 * + the best volume rule for p_volume sites from the same company; never below zero; then print and install.
 */
drop function if exists public.outdoor_quote(uuid, date, date, boolean, boolean);
create or replace function public.outdoor_quote(p_site uuid, p_starts date, p_ends date, p_print boolean, p_install boolean, p_volume int default 1)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s public.outdoor_sites; v_days int; v_months int; v_weeks int; v_month int; v_space int; v_base int; v_adj int; v_lines jsonb := '[]';
  r record; v_ov int;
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
  v_base := v_months * v_month + v_weeks * s.price_week;
  v_space := v_base;
  if v_months > 0 then v_lines := v_lines || jsonb_build_object('key', 'months', 'qty', v_months, 'unit', v_month, 'amount', v_months * v_month); end if;
  if v_weeks > 0 then v_lines := v_lines || jsonb_build_object('key', 'weeks', 'qty', v_weeks, 'unit', s.price_week, 'amount', v_weeks * s.price_week); end if;
  -- length of booking: the best matching rule
  select * into r from public.outdoor_price_rules x
   where x.org_id = s.org_id and x.active and x.kind = 'duration' and x.min_days <= v_days
     and (x.city is null or x.city = s.city) and (x.type_key is null or x.type_key = s.type_key)
   order by x.min_days desc, x.percent limit 1;
  if r.id is not null then
    v_adj := round(v_base * r.percent / 100);
    v_space := v_space + v_adj;
    v_lines := v_lines || jsonb_build_object('key', 'rule', 'kind', 'duration', 'name', r.name, 'percent', r.percent, 'amount', v_adj);
  end if;
  -- seasons and holidays: in proportion to the overlapping days
  for r in select * from public.outdoor_price_rules x
            where x.org_id = s.org_id and x.active and x.kind in ('season', 'holiday') and x.starts <= p_ends and x.ends >= p_starts
              and (x.city is null or x.city = s.city) and (x.type_key is null or x.type_key = s.type_key)
            order by x.starts, x.name loop
    v_ov := least(r.ends, p_ends) - greatest(r.starts, p_starts) + 1;
    v_adj := round(v_base * r.percent / 100 * v_ov / v_days);
    if v_adj <> 0 then
      v_space := v_space + v_adj;
      v_lines := v_lines || jsonb_build_object('key', 'rule', 'kind', r.kind, 'name', r.name, 'percent', r.percent, 'days', v_ov, 'amount', v_adj);
    end if;
  end loop;
  -- number of sites from this company in the same campaign
  select * into r from public.outdoor_price_rules x
   where x.org_id = s.org_id and x.active and x.kind = 'volume' and x.min_sites <= greatest(coalesce(p_volume, 1), 1)
     and (x.city is null or x.city = s.city) and (x.type_key is null or x.type_key = s.type_key)
   order by x.min_sites desc, x.percent limit 1;
  if r.id is not null then
    v_adj := round(v_base * r.percent / 100);
    v_space := v_space + v_adj;
    v_lines := v_lines || jsonb_build_object('key', 'rule', 'kind', 'volume', 'name', r.name, 'percent', r.percent, 'amount', v_adj);
  end if;
  v_space := greatest(v_space, 0);
  if p_print and s.print_fee > 0 then v_lines := v_lines || jsonb_build_object('key', 'print', 'amount', s.print_fee); end if;
  if p_install and s.install_fee > 0 then v_lines := v_lines || jsonb_build_object('key', 'install', 'amount', s.install_fee); end if;
  return jsonb_build_object('ok', true, 'days', v_days, 'base', v_base, 'space', v_space,
    'total', v_space + case when p_print then s.print_fee else 0 end + case when p_install then s.install_fee else 0 end,
    'lines', v_lines);
end; $$;
revoke execute on function public.outdoor_quote(uuid, date, date, boolean, boolean, int) from public;
grant execute on function public.outdoor_quote(uuid, date, date, boolean, boolean, int) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Campaign mode (order now / ask for proposals) and proposals with alternatives
-- ---------------------------------------------------------------------------
alter table public.outdoor_campaigns add column mode text not null default 'order' check (mode in ('order', 'quote'));

create table public.outdoor_proposals (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.outdoor_campaigns(id) on delete cascade,
  vendor_org_id uuid not null references public.organizations(id) on delete cascade,
  status text not null default 'requested' check (status in ('requested', 'sent', 'accepted', 'declined', 'cancelled')),
  valid_until date,
  vendor_note text check (vendor_note is null or char_length(vendor_note) <= 2000),
  order_id uuid references public.orders(id) on delete set null,
  sent_at timestamptz, decided_at timestamptz,
  created_at timestamptz not null default now(),
  unique (campaign_id, vendor_org_id)
);
create table public.outdoor_proposal_items (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null references public.outdoor_proposals(id) on delete cascade,
  site_id uuid not null references public.outdoor_sites(id) on delete cascade,
  starts date not null, ends date not null check (ends >= starts),
  print boolean not null default false, install boolean not null default false,
  list_price int not null check (list_price >= 0),      -- price by the rules when the item was set
  price int not null check (price >= 0),                -- what the company offers
  alternative boolean not null default false,           -- suggested instead of / in addition to what was asked
  replaces_site_id uuid references public.outdoor_sites(id) on delete set null,
  note text check (note is null or char_length(note) <= 300),
  created_at timestamptz not null default now()
);
create index outdoor_proposal_items_p on public.outdoor_proposal_items(proposal_id);
alter table public.outdoor_proposals enable row level security;
alter table public.outdoor_proposal_items enable row level security;
create or replace function public.can_see_outdoor_proposal(p_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.outdoor_proposals p join public.outdoor_campaigns c on c.id = p.campaign_id
                  where p.id = p_id and (public.is_org_member(p.vendor_org_id) or c.buyer_user_id = auth.uid() or public.is_org_member(c.buyer_org_id)
                    or public.is_platform_staff(array['admin','support','finance']::public.platform_role[])));
$$;
create policy outdoor_proposals_read on public.outdoor_proposals for select to authenticated using (public.can_see_outdoor_proposal(id));
create policy outdoor_proposal_items_read on public.outdoor_proposal_items for select to authenticated using (public.can_see_outdoor_proposal(proposal_id));
-- the campaign is visible to companies with a proposal too
drop policy outdoor_campaigns_read on public.outdoor_campaigns;
create policy outdoor_campaigns_read on public.outdoor_campaigns for select to authenticated
  using (buyer_user_id = auth.uid() or public.is_org_member(buyer_org_id)
         or exists (select 1 from public.orders o where o.campaign_id = outdoor_campaigns.id and public.is_org_member(o.vendor_org_id))
         or exists (select 1 from public.outdoor_proposals p where p.campaign_id = outdoor_campaigns.id and public.is_org_member(p.vendor_org_id))
         or public.is_platform_staff(array['admin','support','finance']::public.platform_role[]));

/** One order for one company from priced items (used by the campaign and by an accepted proposal). */
create or replace function public.outdoor_make_order(p_buyer_org uuid, p_vendor uuid, p_camp uuid, p_note text, p_items jsonb, p_status public.order_status, p_booking text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_order uuid; it jsonb; s public.outdoor_sites; v_sub int := 0; v_comm numeric := 0; v_bps int; v_exempt boolean; v_cat uuid;
begin
  select id into v_cat from public.categories where slug = 'billboards';
  select vat_exempt into v_exempt from public.organizations where id = p_vendor;
  v_bps := coalesce(public.resolve_commission_bps(p_vendor, v_cat), 0);
  insert into public.orders(buyer_org_id, buyer_user_id, vendor_org_id, source, fulfillment, buyer_note, status, subtotal, shipping,
                            vat_exempt, vat, total, commission_bps, commission, lead_days, campaign_id)
  values (p_buyer_org, auth.uid(), p_vendor, 'outdoor', 'installation', nullif(trim(p_note), ''), p_status, 0, 0, v_exempt, 0, 0, v_bps, 0, 1, p_camp)
  returning id into v_order;
  for it in select * from jsonb_array_elements(p_items) loop
    select * into s from public.outdoor_sites where id = (it->>'site_id')::uuid and org_id = p_vendor;
    if s.id is null then raise exception 'site not offered by this company'; end if;
    insert into public.outdoor_bookings(site_id, org_id, starts, ends, kind, status, order_id, campaign_id, created_by)
    values (s.id, s.org_id, (it->>'starts')::date, (it->>'ends')::date, 'campaign', p_booking, v_order, p_camp, auth.uid());
    insert into public.order_items(order_id, offering_id, category_id, title, selection, brief, price, price_lines, lead_days)
    values (v_order, null, v_cat, s.name,
            jsonb_build_object('outdoor', true, 'site_id', s.id, 'code', s.code, 'city', s.city, 'type', s.type_key,
                               'starts', it->>'starts', 'ends', it->>'ends', 'days', ((it->>'ends')::date - (it->>'starts')::date + 1),
                               'print', coalesce((it->>'print')::boolean, false), 'install', coalesce((it->>'install')::boolean, false)),
            '{}', (it->>'price')::int, coalesce(it->'lines', '[]'), 1);
    v_sub := v_sub + (it->>'price')::int;
    v_comm := v_comm + (it->>'price')::numeric * v_bps / 10000;
  end loop;
  update public.orders set subtotal = v_sub, vat = case when v_exempt then 0 else round(v_sub * 0.18) end,
         total = v_sub + case when v_exempt then 0 else round(v_sub * 0.18) end, commission = round(v_comm)
   where id = v_order;
  insert into public.order_events(order_id, actor_id, to_status) values (v_order, auth.uid(), p_status);
  return v_order;
end; $$;
revoke execute on function public.outdoor_make_order(uuid, uuid, uuid, text, jsonb, public.order_status, text) from public, anon, authenticated;

drop function if exists public.submit_outdoor_campaign(uuid, text, int, text, jsonb);
/** Order now (sites held, one order per company) or ask each company for a proposal (nothing held yet). */
create or replace function public.submit_outdoor_campaign(p_buyer_org uuid, p_name text, p_budget int, p_note text, p_items jsonb, p_mode text default 'order')
returns uuid language plpgsql security definer set search_path = public as $$
declare v_camp uuid; v_vendor uuid; v_from date; v_to date; v_n int := 0; v_vol int; it jsonb; q jsonb; v_items jsonb; v_prop uuid; s record;
begin
  if auth.uid() is null then raise exception 'auth required'; end if;
  if p_mode not in ('order', 'quote') then raise exception 'invalid mode'; end if;
  if not public.has_org_permission(p_buyer_org, 'orders.purchase') then raise exception 'forbidden'; end if;
  if not exists (select 1 from public.feature_flags where key = 'marketplace.orders' and enabled) then raise exception 'ordering is not open'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'campaign is empty'; end if;
  if jsonb_array_length(p_items) > 100 then raise exception 'too many sites'; end if;
  if (select count(distinct x->>'site_id') from jsonb_array_elements(p_items) x) <> jsonb_array_length(p_items) then raise exception 'duplicate site'; end if;
  select min((x->>'starts')::date), max((x->>'ends')::date) into v_from, v_to from jsonb_array_elements(p_items) x;
  insert into public.outdoor_campaigns(buyer_org_id, buyer_user_id, name, budget, note, starts, ends, mode)
  values (p_buyer_org, auth.uid(), trim(p_name), p_budget, nullif(trim(p_note), ''), v_from, v_to, p_mode) returning id into v_camp;

  for v_vendor in select distinct p.org_id from jsonb_array_elements(p_items) x join public.outdoor_public_sites p on p.id = (x->>'site_id')::uuid loop
    if v_vendor = p_buyer_org then raise exception 'cannot order from your own workspace'; end if;
    select count(*) into v_vol from jsonb_array_elements(p_items) x join public.outdoor_public_sites p on p.id = (x->>'site_id')::uuid where p.org_id = v_vendor;
    v_items := '[]';
    if p_mode = 'quote' then
      insert into public.outdoor_proposals(campaign_id, vendor_org_id) values (v_camp, v_vendor) returning id into v_prop;
    end if;
    for it in select x from jsonb_array_elements(p_items) x join public.outdoor_public_sites p on p.id = (x->>'site_id')::uuid where p.org_id = v_vendor loop
      select code into s from public.outdoor_public_sites where id = (it->>'site_id')::uuid;
      q := public.outdoor_quote((it->>'site_id')::uuid, (it->>'starts')::date, (it->>'ends')::date,
                                coalesce((it->>'print')::boolean, false), coalesce((it->>'install')::boolean, false), v_vol);
      if not (q->>'ok')::boolean then raise exception 'site % cannot be booked: %', s.code, q->>'error'; end if;
      if p_mode = 'quote' then
        insert into public.outdoor_proposal_items(proposal_id, site_id, starts, ends, print, install, list_price, price)
        values (v_prop, (it->>'site_id')::uuid, (it->>'starts')::date, (it->>'ends')::date, coalesce((it->>'print')::boolean, false),
                coalesce((it->>'install')::boolean, false), (q->>'total')::int, (q->>'total')::int);
      else
        v_items := v_items || jsonb_build_object('site_id', it->>'site_id', 'starts', it->>'starts', 'ends', it->>'ends',
          'print', coalesce((it->>'print')::boolean, false), 'install', coalesce((it->>'install')::boolean, false), 'price', (q->>'total')::int, 'lines', q->'lines');
      end if;
      v_n := v_n + 1;
    end loop;
    if p_mode = 'order' then perform public.outdoor_make_order(p_buyer_org, v_vendor, v_camp, p_note, v_items, 'pending_vendor', 'held'); end if;
  end loop;
  if v_n <> jsonb_array_length(p_items) then raise exception 'some sites are not available on TUNNEL'; end if;
  perform public.log_audit(p_buyer_org, 'outdoor.campaign', 'outdoor_campaign', v_camp::text, jsonb_build_object('sites', v_n, 'mode', p_mode));
  return v_camp;
end; $$;
revoke execute on function public.submit_outdoor_campaign(uuid, text, int, text, jsonb, text) from public, anon;
grant execute on function public.submit_outdoor_campaign(uuid, text, int, text, jsonb, text) to authenticated;

/** The company answers: its prices (discounts allowed), alternatives, validity. Replaces the previous answer. */
create or replace function public.outdoor_send_proposal(p_proposal uuid, p_items jsonb, p_valid_until date, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare p public.outdoor_proposals; it jsonb; s public.outdoor_sites; q jsonb; v_vol int;
begin
  select * into p from public.outdoor_proposals where id = p_proposal for update;
  if p.id is null or not public.has_org_permission(p.vendor_org_id, 'orders.manage') then raise exception 'forbidden'; end if;
  if p.status not in ('requested', 'sent') then raise exception 'proposal is closed'; end if;
  if p_valid_until is null or p_valid_until < current_date or p_valid_until > current_date + 120 then raise exception 'invalid validity'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 100 then raise exception 'invalid items'; end if;
  v_vol := jsonb_array_length(p_items) - (select count(*) from jsonb_array_elements(p_items) x where coalesce((x->>'alternative')::boolean, false));
  delete from public.outdoor_proposal_items where proposal_id = p_proposal;
  for it in select * from jsonb_array_elements(p_items) loop
    select * into s from public.outdoor_sites where id = (it->>'site_id')::uuid and org_id = p.vendor_org_id and status = 'active';
    if s.id is null then raise exception 'site not offered by this company'; end if;
    q := public.outdoor_quote(s.id, (it->>'starts')::date, (it->>'ends')::date, coalesce((it->>'print')::boolean, false), coalesce((it->>'install')::boolean, false), greatest(v_vol, 1));
    if not (q->>'ok')::boolean then raise exception 'site % cannot be offered: %', s.code, q->>'error'; end if;
    if (it->>'price')::int < 0 or (it->>'price')::int > (q->>'total')::int * 3 then raise exception 'invalid price'; end if;
    insert into public.outdoor_proposal_items(proposal_id, site_id, starts, ends, print, install, list_price, price, alternative, replaces_site_id, note)
    values (p_proposal, s.id, (it->>'starts')::date, (it->>'ends')::date, coalesce((it->>'print')::boolean, false), coalesce((it->>'install')::boolean, false),
            (q->>'total')::int, (it->>'price')::int, coalesce((it->>'alternative')::boolean, false), nullif(it->>'replaces', '')::uuid, nullif(trim(it->>'note'), ''));
  end loop;
  update public.outdoor_proposals set status = 'sent', valid_until = p_valid_until, vendor_note = nullif(trim(p_note), ''), sent_at = now() where id = p_proposal;
end; $$;

create or replace function public.outdoor_decline_proposal(p_proposal uuid, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare p public.outdoor_proposals; c public.outdoor_campaigns;
begin
  select * into p from public.outdoor_proposals where id = p_proposal for update;
  select * into c from public.outdoor_campaigns where id = p.campaign_id;
  if p.id is null then raise exception 'forbidden'; end if;
  if public.has_org_permission(p.vendor_org_id, 'orders.manage') then
    if p.status not in ('requested', 'sent') then raise exception 'proposal is closed'; end if;
    update public.outdoor_proposals set status = 'declined', vendor_note = coalesce(nullif(trim(p_note), ''), vendor_note), decided_at = now() where id = p_proposal;
  elsif public.has_org_permission(c.buyer_org_id, 'orders.purchase') then
    if p.status not in ('requested', 'sent') then raise exception 'proposal is closed'; end if;
    update public.outdoor_proposals set status = 'cancelled', decided_at = now() where id = p_proposal;
  else raise exception 'forbidden'; end if;
end; $$;

/** The customer accepts chosen items of a sent proposal: one confirmed order at the offered prices (dates are checked again). */
create or replace function public.outdoor_accept_proposal(p_proposal uuid, p_items uuid[])
returns uuid language plpgsql security definer set search_path = public as $$
declare p public.outdoor_proposals; c public.outdoor_campaigns; v_items jsonb; v_order uuid;
begin
  select * into p from public.outdoor_proposals where id = p_proposal for update;
  select * into c from public.outdoor_campaigns where id = p.campaign_id;
  if p.id is null or not public.has_org_permission(c.buyer_org_id, 'orders.purchase') then raise exception 'forbidden'; end if;
  if p.status <> 'sent' then raise exception 'proposal is not open'; end if;
  if p.valid_until < current_date then raise exception 'proposal expired'; end if;
  if not exists (select 1 from public.feature_flags where key = 'marketplace.orders' and enabled) then raise exception 'ordering is not open'; end if;
  select jsonb_agg(jsonb_build_object('site_id', i.site_id, 'starts', i.starts, 'ends', i.ends, 'print', i.print, 'install', i.install, 'price', i.price,
           'lines', jsonb_build_array(jsonb_build_object('key', 'proposal', 'amount', i.price, 'list', i.list_price))))
    into v_items from public.outdoor_proposal_items i where i.proposal_id = p_proposal and i.id = any(p_items);
  if v_items is null or jsonb_array_length(v_items) <> cardinality(p_items) then raise exception 'choose items from the proposal'; end if;
  if (select count(distinct i.site_id) from public.outdoor_proposal_items i where i.proposal_id = p_proposal and i.id = any(p_items)) <> cardinality(p_items) then
    raise exception 'duplicate site';
  end if;
  v_order := public.outdoor_make_order(c.buyer_org_id, p.vendor_org_id, c.id, c.note, v_items, 'accepted', 'confirmed');
  update public.outdoor_proposals set status = 'accepted', order_id = v_order, decided_at = now() where id = p_proposal;
  return v_order;
end; $$;
revoke execute on function public.outdoor_send_proposal(uuid, jsonb, date, text) from public, anon;
revoke execute on function public.outdoor_decline_proposal(uuid, text) from public, anon;
revoke execute on function public.outdoor_accept_proposal(uuid, uuid[]) from public, anon;
revoke execute on function public.can_see_outdoor_proposal(uuid) from public, anon;
grant execute on function public.outdoor_send_proposal(uuid, jsonb, date, text) to authenticated;
grant execute on function public.outdoor_decline_proposal(uuid, text) to authenticated;
grant execute on function public.outdoor_accept_proposal(uuid, uuid[]) to authenticated;
grant execute on function public.can_see_outdoor_proposal(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Installation photos: reviewed by the company before the customer sees them
-- ---------------------------------------------------------------------------
create table public.outdoor_pop_photos (
  file_id uuid primary key references public.file_assets(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  site_id uuid references public.outdoor_sites(id) on delete set null,
  kind text not null default 'installed' check (kind in ('installed', 'live', 'removed', 'issue')),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  review_note text check (review_note is null or char_length(review_note) <= 300),
  reviewed_by uuid references public.profiles(id), reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index outdoor_pop_order on public.outdoor_pop_photos(order_id);
alter table public.outdoor_pop_photos enable row level security;
create policy outdoor_pop_read on public.outdoor_pop_photos for select to authenticated
  using (public.is_org_member(org_id) or (status = 'approved' and public.can_see_order(order_id)));

/** Evidence uploaded on an outdoor order waits for review. */
create or replace function public.outdoor_pop_on_file()
returns trigger language plpgsql security definer set search_path = public as $$
declare o public.orders;
begin
  if new.purpose = 'evidence' and new.entity_type = 'order' then
    select * into o from public.orders where id = new.entity_id;
    if o.source = 'outdoor' and o.vendor_org_id = new.org_id then
      insert into public.outdoor_pop_photos(file_id, order_id, org_id) values (new.id, o.id, o.vendor_org_id) on conflict do nothing;
    end if;
  end if;
  return new;
end; $$;
create trigger file_assets_outdoor_pop after insert on public.file_assets for each row execute function public.outdoor_pop_on_file();
revoke execute on function public.outdoor_pop_on_file() from public, anon, authenticated;

/** A file is readable if its entity is, unless it is an installation photo that is not approved yet (the company still sees it). */
create or replace function public.file_released(p_file uuid, p_org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_org_member(p_org)
      or not exists (select 1 from public.outdoor_pop_photos p where p.file_id = p_file and p.status <> 'approved');
$$;
revoke execute on function public.file_released(uuid, uuid) from public, anon;
grant execute on function public.file_released(uuid, uuid) to authenticated;
drop policy files_read on public.file_assets;
create policy files_read on public.file_assets for select to authenticated
  using (deleted_at is null and public.can_access_entity(entity_type, entity_id) and public.file_released(id, org_id));
do $$
begin
  if exists (select 1 from pg_tables where schemaname = 'storage' and tablename = 'objects') then
    execute 'drop policy if exists files_read on storage.objects';
    execute $p$create policy files_read on storage.objects for select to authenticated
      using (bucket_id = 'files' and (owner_id = auth.uid()::text
        or exists (select 1 from public.file_assets f where f.path = name and f.deleted_at is null
                     and public.can_access_entity(f.entity_type, f.entity_id) and public.file_released(f.id, f.org_id))))$p$;
  end if;
end $$;

create or replace function public.outdoor_review_photo(p_file uuid, p_approve boolean, p_site uuid, p_kind text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare ph public.outdoor_pop_photos;
begin
  select * into ph from public.outdoor_pop_photos where file_id = p_file for update;
  if ph.file_id is null or not public.has_org_permission(ph.org_id, 'orders.manage') then raise exception 'forbidden'; end if;
  if p_kind is not null and p_kind not in ('installed', 'live', 'removed', 'issue') then raise exception 'invalid kind'; end if;
  if p_site is not null and not exists (select 1 from public.order_items i where i.order_id = ph.order_id and (i.selection->>'site_id')::uuid = p_site) then
    raise exception 'site is not in this order';
  end if;
  if not p_approve and coalesce(trim(p_note), '') = '' then raise exception 'a note is required for this decision'; end if;
  update public.outdoor_pop_photos set status = case when p_approve then 'approved' else 'rejected' end,
         site_id = coalesce(p_site, site_id), kind = coalesce(p_kind, kind), review_note = nullif(trim(p_note), ''),
         reviewed_by = auth.uid(), reviewed_at = now()
   where file_id = p_file;
end; $$;
revoke execute on function public.outdoor_review_photo(uuid, boolean, uuid, text, text) from public, anon;
grant execute on function public.outdoor_review_photo(uuid, boolean, uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Landowners, contracts, permits and rent payments (records — no money moves here)
-- ---------------------------------------------------------------------------
create table public.outdoor_landowners (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 120),
  kind text not null default 'private' check (kind in ('private', 'company', 'municipality', 'public_body')),
  contact_name text check (contact_name is null or char_length(contact_name) <= 120),
  phone text check (phone is null or phone ~ '^\+?[0-9 ()-]{9,20}$'),
  email text check (email is null or email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  tax_id text check (tax_id is null or tax_id ~ '^[0-9]{8,9}$'),
  payment_note text check (payment_note is null or char_length(payment_note) <= 300),   -- how they're paid (no account numbers)
  notes text check (notes is null or char_length(notes) <= 2000),
  created_at timestamptz not null default now()
);
create table public.outdoor_contracts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  landowner_id uuid not null references public.outdoor_landowners(id) on delete restrict,
  site_id uuid not null references public.outdoor_sites(id) on delete cascade,
  number text check (number is null or char_length(number) <= 40),
  starts date not null, ends date not null check (ends > starts),
  rent int not null check (rent >= 0),                 -- agorot per period
  period text not null default 'monthly' check (period in ('monthly', 'quarterly', 'yearly')),
  share_bps int not null default 0 check (share_bps between 0 and 10000),   -- revenue share to the landowner
  notice_days int not null default 90 check (notice_days between 0 and 365),
  auto_renew boolean not null default false,
  status text not null default 'active' check (status in ('draft', 'active', 'ended')),
  terms text check (terms is null or char_length(terms) <= 4000),
  created_at timestamptz not null default now()
);
create index outdoor_contracts_org on public.outdoor_contracts(org_id, ends);
create table public.outdoor_permits (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  site_id uuid not null references public.outdoor_sites(id) on delete cascade,
  authority text not null check (char_length(authority) between 2 and 120),
  number text check (number is null or char_length(number) <= 60),
  issued date, expires date not null,
  fee int not null default 0 check (fee >= 0),
  status text not null default 'valid' check (status in ('pending', 'valid', 'renewal', 'expired', 'rejected')),
  notes text check (notes is null or char_length(notes) <= 1000),
  created_at timestamptz not null default now()
);
create index outdoor_permits_org on public.outdoor_permits(org_id, expires);
create table public.outdoor_rent_payments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  contract_id uuid not null references public.outdoor_contracts(id) on delete cascade,
  due date not null,
  amount int not null check (amount >= 0),
  status text not null default 'due' check (status in ('due', 'paid', 'cancelled')),
  paid_at date, reference text check (reference is null or char_length(reference) <= 80),
  created_at timestamptz not null default now(),
  unique (contract_id, due)
);
create index outdoor_rent_due on public.outdoor_rent_payments(org_id, status, due);
do $$ declare t text; begin
  foreach t in array array['outdoor_landowners', 'outdoor_contracts', 'outdoor_permits', 'outdoor_rent_payments'] loop
    execute format('alter table public.%I enable row level security', t);
    -- money and contracts: managers and finance only
    execute format('create policy %I on public.%I for select to authenticated using (public.has_org_permission(org_id, %L) or public.has_org_permission(org_id, %L))', t || '_read', t, 'catalog.manage', 'finance.view');
    execute format('create policy %I on public.%I for all to authenticated using (public.has_org_permission(org_id, %L)) with check (public.has_org_permission(org_id, %L))', t || '_manage', t, 'catalog.manage', 'catalog.manage');
  end loop;
end $$;
-- a contract's site and landowner must be the same company's
create or replace function public.outdoor_contract_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.outdoor_sites where id = new.site_id and org_id = new.org_id)
     or not exists (select 1 from public.outdoor_landowners where id = new.landowner_id and org_id = new.org_id) then
    raise exception 'forbidden';
  end if;
  return new;
end; $$;
create trigger outdoor_contracts_guard before insert or update on public.outdoor_contracts for each row execute function public.outdoor_contract_guard();
create or replace function public.outdoor_permit_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.outdoor_sites where id = new.site_id and org_id = new.org_id) then raise exception 'forbidden'; end if;
  return new;
end; $$;
create trigger outdoor_permits_guard before insert or update on public.outdoor_permits for each row execute function public.outdoor_permit_guard();
revoke execute on function public.outdoor_contract_guard() from public, anon, authenticated;
revoke execute on function public.outdoor_permit_guard() from public, anon, authenticated;

/** Rent schedule for a contract (idempotent): one row per period from start to end. */
create or replace function public.outdoor_rent_schedule(p_contract uuid)
returns int language plpgsql security definer set search_path = public as $$
declare c public.outdoor_contracts; d date; step interval; n int := 0;
begin
  select * into c from public.outdoor_contracts where id = p_contract;
  if c.id is null or not public.has_org_permission(c.org_id, 'catalog.manage') then raise exception 'forbidden'; end if;
  step := case c.period when 'monthly' then interval '1 month' when 'quarterly' then interval '3 months' else interval '1 year' end;
  d := c.starts;
  while d <= c.ends and n < 400 loop
    insert into public.outdoor_rent_payments(org_id, contract_id, due, amount) values (c.org_id, c.id, d, c.rent) on conflict (contract_id, due) do nothing;
    d := (d + step)::date; n := n + 1;
  end loop;
  return n;
end; $$;
revoke execute on function public.outdoor_rent_schedule(uuid) from public, anon;
grant execute on function public.outdoor_rent_schedule(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Digital screens: groundwork. Status is never 'connected' without a successful test from the server.
-- ---------------------------------------------------------------------------
create table public.outdoor_screen_integrations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  provider text not null check (provider in ('broadsign', 'scala', 'xibo', 'yodeck', 'custom_api')),
  label text check (label is null or char_length(label) <= 80),
  endpoint text check (endpoint is null or (endpoint ~ '^https://[^\s]+$' and char_length(endpoint) <= 300)),
  status text not null default 'not_connected' check (status in ('not_connected', 'testing', 'failed', 'connected')),
  last_test_at timestamptz, last_error text check (last_error is null or char_length(last_error) <= 500),
  created_at timestamptz not null default now(),
  unique (org_id, provider)
);
alter table public.outdoor_screen_integrations enable row level security;
create policy outdoor_screens_read on public.outdoor_screen_integrations for select to authenticated using (public.has_org_permission(org_id, 'catalog.manage'));
create policy outdoor_screens_ins on public.outdoor_screen_integrations for insert to authenticated
  with check (public.has_org_permission(org_id, 'catalog.manage') and status = 'not_connected');
create policy outdoor_screens_upd on public.outdoor_screen_integrations for update to authenticated
  using (public.has_org_permission(org_id, 'catalog.manage')) with check (public.has_org_permission(org_id, 'catalog.manage') and status in ('not_connected', 'failed'));
create policy outdoor_screens_del on public.outdoor_screen_integrations for delete to authenticated using (public.has_org_permission(org_id, 'catalog.manage'));

alter table public.outdoor_sites add column screen_external_id text check (screen_external_id is null or char_length(screen_external_id) <= 80);

/** Plays reported per site and day. Manual reports are never "verified"; only a connected integration could verify. */
create table public.outdoor_play_reports (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  site_id uuid not null references public.outdoor_sites(id) on delete cascade,
  order_id uuid references public.orders(id) on delete set null,
  day date not null,
  plays int not null check (plays between 0 and 100000),
  source text not null default 'manual' check (source in ('manual', 'integration')),
  verified boolean not null default false check (not verified or source = 'integration'),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (site_id, order_id, day, source)
);
alter table public.outdoor_play_reports enable row level security;
create policy outdoor_plays_read on public.outdoor_play_reports for select to authenticated
  using (public.is_org_member(org_id) or (order_id is not null and public.can_see_order(order_id)));
create policy outdoor_plays_ins on public.outdoor_play_reports for insert to authenticated
  with check (public.has_org_permission(org_id, 'orders.manage') and source = 'manual' and not verified
              and exists (select 1 from public.outdoor_sites s where s.id = site_id and s.org_id = outdoor_play_reports.org_id));
