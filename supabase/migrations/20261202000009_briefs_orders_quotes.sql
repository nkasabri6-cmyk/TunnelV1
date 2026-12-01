-- Brief engine, cart, orders (split per vendor, server-priced), order lifecycle, quote requests & quotes.
-- No money moves here: payment_status stays 'unpaid' until a payment provider is connected (section 22).

-- ---------------------------------------------------------------------------
-- Briefs (section 9)
-- ---------------------------------------------------------------------------
create table public.brief_templates (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories(id) on delete cascade,
  fields jsonb not null check (jsonb_typeof(fields) = 'array' and jsonb_array_length(fields) between 1 and 40),
  deliverables jsonb not null default '{}', -- defaults: revisions, source files, usage rights
  updated_at timestamptz not null default now(),
  unique (category_id)
);
alter table public.brief_templates enable row level security;
create policy brief_templates_read on public.brief_templates for select to anon, authenticated using (true);
create policy brief_templates_admin on public.brief_templates for all to authenticated
  using (public.is_platform_staff(array['admin']::public.platform_role[]))
  with check (public.is_platform_staff(array['admin']::public.platform_role[]));

-- vendor's extra questions per offering
alter table public.offerings add column if not exists brief_fields jsonb not null default '[]'
  check (jsonb_typeof(brief_fields) = 'array' and jsonb_array_length(brief_fields) <= 20);

-- Template for a category: its own, else its parent's.
create or replace function public.brief_for_category(p_category uuid)
returns jsonb language sql stable set search_path = public as $$
  select coalesce(
    (select jsonb_build_object('fields', fields, 'deliverables', deliverables) from public.brief_templates where category_id = p_category),
    (select jsonb_build_object('fields', bt.fields, 'deliverables', bt.deliverables) from public.brief_templates bt
       join public.categories c on c.parent_id = bt.category_id where c.id = p_category),
    '{"fields": [], "deliverables": {}}'::jsonb);
$$;

-- Returns missing/invalid field keys (empty = valid). Types: text, textarea, select, multiselect, number, date, url.
create or replace function public.validate_brief(p_fields jsonb, p_answers jsonb)
returns text[] language plpgsql immutable set search_path = public as $$
declare f jsonb; v jsonb; e text[] := '{}'; k text;
begin
  if jsonb_typeof(coalesce(p_answers, '{}')) is distinct from 'object' then return array['brief']; end if;
  if octet_length(coalesce(p_answers, '{}')::text) > 32000 then return array['brief_too_large']; end if;
  for f in select * from jsonb_array_elements(coalesce(p_fields, '[]')) loop
    k := f->>'key'; v := p_answers->k;
    if v is null or v = '""'::jsonb or v = '[]'::jsonb then
      if coalesce((f->>'required')::boolean, false) then e := array_append(e, k); end if;
      continue;
    end if;
    case f->>'type'
      when 'number' then if jsonb_typeof(v) is distinct from 'number' then e := array_append(e, k); end if;
      when 'select' then
        if not exists (select 1 from jsonb_array_elements(f->'choices') c where c->'value' = v) then e := array_append(e, k); end if;
      when 'multiselect' then
        if jsonb_typeof(v) is distinct from 'array'
           or exists (select 1 from jsonb_array_elements(v) x where not exists (select 1 from jsonb_array_elements(f->'choices') c where c->'value' = x)) then
          e := array_append(e, k);
        end if;
      when 'date' then if (v #>> '{}') !~ '^\d{4}-\d{2}-\d{2}$' then e := array_append(e, k); end if;
      when 'url' then if (v #>> '{}') !~ '^https?://[^\s]{3,}$' then e := array_append(e, k); end if;
      else if jsonb_typeof(v) is distinct from 'string' or char_length(v #>> '{}') > 4000 then e := array_append(e, k); end if;
    end case;
  end loop;
  return e;
end; $$;

-- ---------------------------------------------------------------------------
-- Cart (per user)
-- ---------------------------------------------------------------------------
create table public.cart_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  offering_id uuid not null references public.offerings(id) on delete cascade,
  selection jsonb not null,
  brief jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index cart_items_user_idx on public.cart_items(user_id);
alter table public.cart_items enable row level security;
create policy cart_own on public.cart_items for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Orders
-- ---------------------------------------------------------------------------
create type public.order_status as enum (
  'pending_vendor', 'accepted', 'in_production', 'ready', 'shipped', 'delivered', 'completed', 'declined', 'cancelled');
create type public.payment_status as enum ('unpaid', 'paid', 'partially_refunded', 'refunded');

create sequence public.order_number_seq start 1001;

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  number text not null unique default ('TN-' || nextval('public.order_number_seq')),
  buyer_org_id uuid not null references public.organizations(id),
  buyer_user_id uuid not null references public.profiles(id),
  vendor_org_id uuid not null references public.organizations(id),
  source text not null default 'marketplace' check (source in ('marketplace', 'quote')),
  quote_id uuid,
  status public.order_status not null default 'pending_vendor',
  payment_status public.payment_status not null default 'unpaid',
  fulfillment text not null check (fulfillment in ('pickup', 'shipping', 'digital')),
  shipping_address jsonb,
  buyer_note text check (buyer_note is null or char_length(buyer_note) <= 2000),
  subtotal int not null check (subtotal >= 0),          -- agorot, before VAT, excl. shipping
  shipping int not null default 0 check (shipping >= 0),
  vat_exempt boolean not null,
  vat int not null check (vat >= 0),
  total int not null check (total >= 0),
  commission_bps int not null check (commission_bps between 0 and 5000),
  commission int not null check (commission >= 0),       -- on subtotal before VAT, excl. shipping (docs/RESEARCH.md §5)
  lead_days int not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (buyer_org_id <> vendor_org_id)
);
create index orders_buyer_idx on public.orders(buyer_org_id, created_at desc);
create index orders_vendor_idx on public.orders(vendor_org_id, created_at desc);
create trigger orders_touch before update on public.orders for each row execute function public.touch_updated_at();

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  offering_id uuid references public.offerings(id) on delete set null,
  category_id uuid not null references public.categories(id),
  title text not null,
  selection jsonb not null,
  brief jsonb not null default '{}',
  price int not null check (price >= 0),
  price_lines jsonb not null,
  lead_days int not null
);
create index order_items_order_idx on public.order_items(order_id);

create table public.order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  actor_id uuid references public.profiles(id),
  from_status public.order_status,
  to_status public.order_status,
  note text check (note is null or char_length(note) <= 2000),
  created_at timestamptz not null default now()
);
create index order_events_order_idx on public.order_events(order_id, created_at);

create or replace function public.can_see_order(p_order uuid, p_perm text default 'orders.view')
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.orders o where o.id = p_order
    and (public.has_org_permission(o.buyer_org_id, p_perm) or public.has_org_permission(o.vendor_org_id, p_perm)
         or o.buyer_user_id = auth.uid()))
    or public.is_platform_staff(array['admin','support','finance']::public.platform_role[]);
$$;

alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_events enable row level security;
create policy orders_read on public.orders for select to authenticated using (public.can_see_order(id));
create policy order_items_read on public.order_items for select to authenticated using (public.can_see_order(order_id));
create policy order_events_read on public.order_events for select to authenticated using (public.can_see_order(order_id));
-- all writes through RPCs below

insert into public.permissions(key, module, description) values ('orders.purchase', 'orders', 'Place orders and quote requests for the workspace')
on conflict do nothing;
update public.role_templates set permissions = permissions || '{orders.purchase}' where key in ('manager', 'sales', 'project_manager');
update public.org_roles set permissions = permissions || '{orders.purchase}'
 where is_system and key in ('manager', 'sales', 'project_manager') and not ('orders.purchase' = any(permissions));

insert into public.feature_flags(key, enabled, description) values
  ('marketplace.orders', false, 'Order requests without online payment (vendor confirms; payment arranged with vendor until a payment provider is connected)')
on conflict do nothing;

-- Places one order per vendor. Prices, VAT and commission are computed here, never trusted from the client.
create or replace function public.place_order(p_buyer_org uuid, p_cart_item_ids uuid[], p_fulfillment text, p_address jsonb, p_note text)
returns uuid[] language plpgsql security definer set search_path = public as $$
declare
  ci record; r jsonb; v_vendor uuid; v_orders uuid[] := '{}'; v_order uuid; v_sub int; v_ship int; v_exempt boolean; v_bps int;
  v_comm numeric; v_lead int; v_cat uuid; v_brief jsonb; v_err text[];
begin
  if auth.uid() is null then raise exception 'auth required'; end if;
  if not public.has_org_permission(p_buyer_org, 'orders.purchase') then raise exception 'forbidden'; end if;
  if not exists (select 1 from public.feature_flags where key = 'marketplace.orders' and enabled) then raise exception 'ordering is not open'; end if;
  if p_fulfillment not in ('pickup', 'shipping', 'digital') then raise exception 'invalid fulfillment'; end if;
  if p_fulfillment = 'shipping' and (p_address is null or coalesce(p_address->>'city', '') = '' or coalesce(p_address->>'street', '') = '') then
    raise exception 'address required';
  end if;
  if coalesce(cardinality(p_cart_item_ids), 0) = 0 then raise exception 'cart is empty'; end if;

  for v_vendor in
    select distinct f.org_id from public.cart_items c join public.offerings f on f.id = c.offering_id
    where c.id = any(p_cart_item_ids) and c.user_id = auth.uid()
  loop
    if v_vendor = p_buyer_org then raise exception 'cannot order from your own workspace'; end if;
    if not public.is_public_vendor(v_vendor) then raise exception 'vendor unavailable'; end if;
    select vat_exempt into v_exempt from public.organizations where id = v_vendor;
    insert into public.orders(buyer_org_id, buyer_user_id, vendor_org_id, fulfillment, shipping_address, buyer_note,
                              subtotal, shipping, vat_exempt, vat, total, commission_bps, commission, lead_days)
    values (p_buyer_org, auth.uid(), v_vendor, p_fulfillment, case when p_fulfillment = 'shipping' then p_address end,
            nullif(trim(p_note), ''), 0, 0, v_exempt, 0, 0, 0, 0, 1)
    returning id into v_order;
    v_sub := 0; v_ship := 0; v_comm := 0; v_lead := 1;
    for ci in
      select c.*, f.title, f.category_id, f.status, f.fulfillment ful, f.shipping_fee, f.brief_fields
      from public.cart_items c join public.offerings f on f.id = c.offering_id
      where c.id = any(p_cart_item_ids) and c.user_id = auth.uid() and f.org_id = v_vendor
      for update of c
    loop
      if ci.status <> 'published' then raise exception 'item no longer available: %', ci.title; end if;
      if not coalesce((ci.ful->>p_fulfillment)::boolean, false) then raise exception 'fulfillment not offered: %', ci.title; end if;
      r := public.price_offering(ci.offering_id, ci.selection);
      if not (r->>'ok')::boolean then raise exception 'price unavailable for %: %', ci.title, r->'errors'; end if;
      v_brief := public.brief_for_category(ci.category_id);
      v_err := public.validate_brief((v_brief->'fields') || ci.brief_fields, ci.brief);
      if cardinality(v_err) > 0 then raise exception 'brief incomplete for %: %', ci.title, v_err; end if;
      insert into public.order_items(order_id, offering_id, category_id, title, selection, brief, price, price_lines, lead_days)
      values (v_order, ci.offering_id, ci.category_id, ci.title, ci.selection, ci.brief, (r->>'total')::int, r->'lines', (r->>'lead_days')::int);
      v_bps := coalesce(public.resolve_commission_bps(v_vendor, ci.category_id), 0);
      v_comm := v_comm + (r->>'total')::numeric * v_bps / 10000;
      v_sub := v_sub + (r->>'total')::int;
      v_lead := greatest(v_lead, (r->>'lead_days')::int);
      if p_fulfillment = 'shipping' then v_ship := greatest(v_ship, ci.shipping_fee); end if;
      delete from public.cart_items where id = ci.id;
    end loop;
    update public.orders set
      subtotal = v_sub, shipping = v_ship,
      vat = case when v_exempt then 0 else round((v_sub + v_ship) * 0.18) end,
      total = v_sub + v_ship + case when v_exempt then 0 else round((v_sub + v_ship) * 0.18) end,
      commission = round(v_comm),
      commission_bps = case when v_sub > 0 then round(v_comm * 10000 / v_sub) else 0 end,
      lead_days = v_lead
    where id = v_order;
    insert into public.order_events(order_id, actor_id, to_status) values (v_order, auth.uid(), 'pending_vendor');
    perform public.log_audit(p_buyer_org, 'order.place', 'order', v_order::text, '{}');
    v_orders := v_orders || v_order;
  end loop;
  if cardinality(v_orders) = 0 then raise exception 'cart is empty'; end if;
  return v_orders;
end; $$;

-- Order state machine: who may move an order from which status to which.
create or replace function public.transition_order(p_order uuid, p_to public.order_status, p_note text default null)
returns public.orders language plpgsql security definer set search_path = public as $$
declare o public.orders; v_from public.order_status; is_vendor boolean; is_buyer boolean; ok boolean := false;
begin
  select * into o from public.orders where id = p_order for update;
  if o.id is null then raise exception 'not found'; end if;
  is_vendor := public.has_org_permission(o.vendor_org_id, 'orders.manage');
  is_buyer := public.has_org_permission(o.buyer_org_id, 'orders.purchase') or o.buyer_user_id = auth.uid();
  if is_vendor then
    ok := (o.status, p_to) in (('pending_vendor','accepted'), ('pending_vendor','declined'), ('accepted','in_production'),
            ('in_production','ready'), ('ready','shipped'), ('ready','delivered'), ('shipped','delivered'), ('accepted','cancelled'));
  end if;
  if not ok and is_buyer then
    ok := (o.status, p_to) in (('pending_vendor','cancelled'), ('delivered','completed'), ('shipped','completed'));
  end if;
  if not ok then raise exception 'transition not allowed'; end if;
  if p_to in ('declined', 'cancelled') and coalesce(trim(p_note), '') = '' then raise exception 'a note is required for this decision'; end if;
  v_from := o.status;
  update public.orders set status = p_to where id = p_order returning * into o;
  insert into public.order_events(order_id, actor_id, from_status, to_status, note)
  values (p_order, auth.uid(), v_from, p_to, nullif(trim(p_note), ''));
  return o;
end; $$;

create or replace function public.add_order_note(p_order uuid, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  -- only the parties to the order (staff read the thread but don't post in it)
  if not exists (select 1 from public.orders o where o.id = p_order
                 and (public.is_org_member(o.buyer_org_id) or public.is_org_member(o.vendor_org_id) or o.buyer_user_id = auth.uid())) then
    raise exception 'forbidden';
  end if;
  if coalesce(trim(p_note), '') = '' or char_length(p_note) > 2000 then raise exception 'invalid note'; end if;
  insert into public.order_events(order_id, actor_id, note) values (p_order, auth.uid(), trim(p_note));
end; $$;

-- ---------------------------------------------------------------------------
-- Quote requests (RFQ) and quotes (section 10)
-- ---------------------------------------------------------------------------
create type public.rfq_status as enum ('open', 'awarded', 'closed');
create type public.quote_status as enum ('submitted', 'withdrawn', 'accepted', 'rejected');

create table public.quote_requests (
  id uuid primary key default gen_random_uuid(),
  buyer_org_id uuid not null references public.organizations(id) on delete cascade,
  buyer_user_id uuid not null references public.profiles(id),
  category_id uuid not null references public.categories(id),
  offering_id uuid references public.offerings(id) on delete set null,
  target_vendor_id uuid references public.organizations(id),   -- null = open to all approved vendors in the category
  title text not null check (char_length(title) between 3 and 140),
  brief jsonb not null default '{}',
  budget_min int check (budget_min is null or budget_min >= 0),
  budget_max int check (budget_max is null or budget_max >= coalesce(budget_min, 0)),
  needed_by date,
  status public.rfq_status not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index quote_requests_cat_idx on public.quote_requests(category_id, status);
create trigger quote_requests_touch before update on public.quote_requests for each row execute function public.touch_updated_at();

create table public.quotes (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.quote_requests(id) on delete cascade,
  vendor_org_id uuid not null references public.organizations(id),
  submitted_by uuid not null references public.profiles(id),
  price int not null check (price > 0),                 -- agorot before VAT
  vat_exempt boolean not null,
  lead_days int not null check (lead_days between 1 and 365),
  deliverables text not null check (char_length(deliverables) between 3 and 4000),
  revisions int check (revisions is null or revisions between 0 and 50),
  source_files boolean not null default false,
  usage_rights text check (usage_rights is null or char_length(usage_rights) <= 1000),
  valid_until date not null,
  status public.quote_status not null default 'submitted',
  created_at timestamptz not null default now(),
  unique (request_id, vendor_org_id)
);

-- Categories a vendor was approved for (incl. the parents of approved subcategories).
create or replace function public.vendor_categories(p_org uuid)
returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct x), '{}') from (
    select unnest(a.category_ids) x from public.vendor_applications a where a.org_id = p_org and a.status = 'approved'
    union
    select c.parent_id from public.vendor_applications a join public.categories c on c.id = any(a.category_ids)
     where a.org_id = p_org and a.status = 'approved' and c.parent_id is not null
  ) s;
$$;

create or replace function public.can_quote(p_request uuid, p_vendor uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.quote_requests r where r.id = p_request and r.status = 'open'
    and r.buyer_org_id <> p_vendor and public.is_public_vendor(p_vendor)
    and (r.target_vendor_id = p_vendor or (r.target_vendor_id is null and r.category_id = any(public.vendor_categories(p_vendor)))));
$$;

-- Policy helpers (security definer) — break the quote_requests <-> quotes policy cycle.
create or replace function public.is_rfq_buyer(p_request uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.quote_requests r where r.id = p_request
    and (public.has_org_permission(r.buyer_org_id, 'orders.view') or r.buyer_user_id = auth.uid()));
$$;
create or replace function public.vendor_has_quoted(p_request uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.quotes q where q.request_id = p_request and public.has_org_permission(q.vendor_org_id, 'orders.manage'));
$$;

alter table public.quote_requests enable row level security;
alter table public.quotes enable row level security;
create policy rfq_buyer on public.quote_requests for select to authenticated
  using (public.has_org_permission(buyer_org_id, 'orders.view') or buyer_user_id = auth.uid());
create policy rfq_vendor on public.quote_requests for select to authenticated
  using (exists (select 1 from public.memberships m where m.user_id = auth.uid()
                  and public.has_org_permission(m.org_id, 'orders.manage') and public.can_quote(quote_requests.id, m.org_id))
         or public.vendor_has_quoted(quote_requests.id));
create policy rfq_staff on public.quote_requests for select to authenticated using (public.is_platform_staff(array['admin','support']::public.platform_role[]));
create policy quotes_vendor on public.quotes for select to authenticated using (public.has_org_permission(vendor_org_id, 'orders.manage'));
create policy quotes_buyer on public.quotes for select to authenticated
  using (public.is_rfq_buyer(request_id) and status <> 'withdrawn');

create or replace function public.create_quote_request(p_buyer_org uuid, p_category uuid, p_offering uuid, p_vendor uuid, p_title text,
                                                       p_brief jsonb, p_budget_min int, p_budget_max int, p_needed_by date)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_fields jsonb; v_err text[];
begin
  if not public.has_org_permission(p_buyer_org, 'orders.purchase') then raise exception 'forbidden'; end if;
  if p_vendor is not null and (not public.is_public_vendor(p_vendor) or p_vendor = p_buyer_org) then raise exception 'vendor unavailable'; end if;
  if p_offering is not null and not exists (select 1 from public.offerings where id = p_offering and status = 'published' and org_id = coalesce(p_vendor, org_id)) then
    raise exception 'offering unavailable';
  end if;
  if p_needed_by is not null and p_needed_by < current_date then raise exception 'date in the past'; end if;
  v_fields := public.brief_for_category(p_category)->'fields';
  if p_offering is not null then v_fields := v_fields || (select brief_fields from public.offerings where id = p_offering); end if;
  v_err := public.validate_brief(v_fields, p_brief);
  if cardinality(v_err) > 0 then raise exception 'brief incomplete: %', v_err; end if;
  insert into public.quote_requests(buyer_org_id, buyer_user_id, category_id, offering_id, target_vendor_id, title, brief, budget_min, budget_max, needed_by)
  values (p_buyer_org, auth.uid(), p_category, p_offering, p_vendor, trim(p_title), coalesce(p_brief, '{}'), p_budget_min, p_budget_max, p_needed_by)
  returning id into v_id;
  perform public.log_audit(p_buyer_org, 'rfq.create', 'quote_request', v_id::text, '{}');
  return v_id;
end; $$;

create or replace function public.submit_quote(p_request uuid, p_vendor uuid, p_price int, p_lead int, p_deliverables text,
                                               p_revisions int, p_source_files boolean, p_usage text, p_valid_until date)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.has_org_permission(p_vendor, 'orders.manage') then raise exception 'forbidden'; end if;
  if not public.can_quote(p_request, p_vendor) then raise exception 'cannot quote on this request'; end if;
  if p_valid_until < current_date then raise exception 'date in the past'; end if;
  insert into public.quotes(request_id, vendor_org_id, submitted_by, price, vat_exempt, lead_days, deliverables, revisions, source_files, usage_rights, valid_until)
  values (p_request, p_vendor, auth.uid(), p_price, (select vat_exempt from public.organizations where id = p_vendor), p_lead, trim(p_deliverables),
          p_revisions, coalesce(p_source_files, false), nullif(trim(p_usage), ''), p_valid_until)
  on conflict (request_id, vendor_org_id) do update set
    price = excluded.price, lead_days = excluded.lead_days, deliverables = excluded.deliverables, revisions = excluded.revisions,
    source_files = excluded.source_files, usage_rights = excluded.usage_rights, valid_until = excluded.valid_until,
    status = 'submitted', submitted_by = auth.uid(), created_at = now()
  returning id into v_id;
  perform public.log_audit(p_vendor, 'quote.submit', 'quote', v_id::text, '{}');
  return v_id;
end; $$;

-- Accepting a quote creates the order (with commission) and closes the request.
create or replace function public.accept_quote(p_quote uuid, p_fulfillment text, p_address jsonb, p_note text)
returns uuid language plpgsql security definer set search_path = public as $$
declare q public.quotes; r public.quote_requests; v_order uuid; v_bps int; v_vat int;
begin
  select * into q from public.quotes where id = p_quote for update;
  select * into r from public.quote_requests where id = q.request_id for update;
  if q.id is null or not public.has_org_permission(r.buyer_org_id, 'orders.purchase') then raise exception 'forbidden'; end if;
  if r.status <> 'open' or q.status <> 'submitted' then raise exception 'quote no longer available'; end if;
  if q.valid_until < current_date then raise exception 'quote expired'; end if;
  if not public.is_public_vendor(q.vendor_org_id) then raise exception 'vendor unavailable'; end if;
  if not exists (select 1 from public.feature_flags where key = 'marketplace.orders' and enabled) then raise exception 'ordering is not open'; end if;
  if p_fulfillment not in ('pickup', 'shipping', 'digital') then raise exception 'invalid fulfillment'; end if;
  v_bps := coalesce(public.resolve_commission_bps(q.vendor_org_id, r.category_id), 0);
  v_vat := case when q.vat_exempt then 0 else round(q.price * 0.18) end;
  insert into public.orders(buyer_org_id, buyer_user_id, vendor_org_id, source, quote_id, fulfillment, shipping_address, buyer_note,
                            subtotal, shipping, vat_exempt, vat, total, commission_bps, commission, lead_days)
  values (r.buyer_org_id, auth.uid(), q.vendor_org_id, 'quote', q.id, p_fulfillment, case when p_fulfillment = 'shipping' then p_address end,
          nullif(trim(p_note), ''), q.price, 0, q.vat_exempt, v_vat, q.price + v_vat, v_bps, round(q.price::numeric * v_bps / 10000), q.lead_days)
  returning id into v_order;
  insert into public.order_items(order_id, offering_id, category_id, title, selection, brief, price, price_lines, lead_days)
  values (v_order, r.offering_id, r.category_id, r.title, '{}', r.brief, q.price,
          jsonb_build_array(jsonb_build_object('key', 'quote', 'amount', q.price)), q.lead_days);
  update public.quotes set status = case when id = q.id then 'accepted'::public.quote_status else 'rejected'::public.quote_status end
   where request_id = r.id and status = 'submitted';
  update public.quote_requests set status = 'awarded' where id = r.id;
  insert into public.order_events(order_id, actor_id, to_status) values (v_order, auth.uid(), 'pending_vendor');
  perform public.log_audit(r.buyer_org_id, 'quote.accept', 'quote', q.id::text, jsonb_build_object('order', v_order));
  return v_order;
end; $$;

create or replace function public.close_quote_request(p_request uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.quote_requests set status = 'closed'
   where id = p_request and status = 'open' and public.has_org_permission(buyer_org_id, 'orders.purchase');
  if not found then raise exception 'forbidden'; end if;
end; $$;

create or replace function public.withdraw_quote(p_quote uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.quotes set status = 'withdrawn'
   where id = p_quote and status = 'submitted' and public.has_org_permission(vendor_org_id, 'orders.manage');
  if not found then raise exception 'forbidden'; end if;
end; $$;

-- Public vendor list of names for quote comparison (buyer can see vendor names of quotes they received)
create or replace function public.org_display_names(p_ids uuid[])
returns table(id uuid, name text, slug citext) language sql stable security definer set search_path = public as $$
  select o.id, o.name, o.slug from public.organizations o
  where o.id = any(p_ids) and (o.vendor_status = 'approved' or public.is_org_member(o.id)
    or exists (select 1 from public.orders x where (x.vendor_org_id = o.id or x.buyer_org_id = o.id) and public.can_see_order(x.id))
    or exists (select 1 from public.quote_requests r where r.buyer_org_id = o.id
                and exists (select 1 from public.quotes q where q.request_id = r.id and public.has_org_permission(q.vendor_org_id, 'orders.manage'))));
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('brief_for_category','validate_brief','can_see_order','place_order','transition_order',
      'add_order_note','vendor_categories','can_quote','create_quote_request','submit_quote','accept_quote','close_quote_request',
      'withdraw_quote','org_display_names','is_rfq_buyer','vendor_has_quoted')
  loop execute format('revoke execute on function %s from public, anon, authenticated', f); end loop;
end $$;
grant execute on function public.brief_for_category(uuid) to anon, authenticated;
grant execute on function public.validate_brief(jsonb, jsonb) to anon, authenticated;
grant execute on function public.can_see_order(uuid, text) to authenticated;
grant execute on function public.can_quote(uuid, uuid) to authenticated;
grant execute on function public.vendor_categories(uuid) to authenticated;
grant execute on function public.place_order(uuid, uuid[], text, jsonb, text) to authenticated;
grant execute on function public.transition_order(uuid, public.order_status, text) to authenticated;
grant execute on function public.add_order_note(uuid, text) to authenticated;
grant execute on function public.create_quote_request(uuid, uuid, uuid, uuid, text, jsonb, int, int, date) to authenticated;
grant execute on function public.submit_quote(uuid, uuid, int, int, text, int, boolean, text, date) to authenticated;
grant execute on function public.accept_quote(uuid, text, jsonb, text) to authenticated;
grant execute on function public.close_quote_request(uuid) to authenticated;
grant execute on function public.withdraw_quote(uuid) to authenticated;
grant execute on function public.org_display_names(uuid[]) to authenticated;
grant execute on function public.is_rfq_buyer(uuid) to authenticated;
grant execute on function public.vendor_has_quoted(uuid) to authenticated;
