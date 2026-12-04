-- M32: Campaign Marketplace + B2B purchasing.
-- A buyer (private customer or business) plans one campaign from several services and businesses: a budget,
-- dates and lines (design, photo, print, outdoor …). Each line goes out as a real quote request to a chosen
-- business (or to the market); the accepted quote becomes a real order, linked back to the line. Businesses
-- only ever see their own request/order — never the campaign. A business can attach any purchase to one of
-- its projects, so the cost lands in the project's profitability.

create table public.buyer_campaigns (
  id uuid primary key default gen_random_uuid(),
  buyer_org_id uuid not null references public.organizations(id) on delete cascade,
  created_by uuid references public.profiles(id),
  name text not null check (char_length(name) between 2 and 80),
  goal text check (goal is null or char_length(goal) <= 1000),
  budget int check (budget is null or budget between 0 and 100000000),        -- agorot incl. VAT
  starts_on date, ends_on date,
  project_id uuid references public.projects(id) on delete set null,       -- business buyers: their own project
  status text not null default 'planning' check (status in ('planning', 'active', 'completed', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);
create index buyer_campaigns_org on public.buyer_campaigns(buyer_org_id, created_at desc);
create trigger buyer_campaigns_touch before update on public.buyer_campaigns for each row execute function public.touch_updated_at();

create table public.campaign_lines (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.buyer_campaigns(id) on delete cascade,
  category_id uuid not null references public.categories(id),
  title text not null check (char_length(title) between 2 and 120),
  brief text check (brief is null or char_length(brief) <= 2000),
  budget int check (budget is null or budget between 0 and 100000000),
  due_on date,
  depends_on uuid references public.campaign_lines(id) on delete set null,   -- e.g. print waits for design
  vendor_org_id uuid references public.organizations(id) on delete set null,
  quote_request_id uuid references public.quote_requests(id) on delete set null,
  order_id uuid references public.orders(id) on delete set null,
  sort int not null default 100,
  created_at timestamptz not null default now()
);
create index campaign_lines_campaign on public.campaign_lines(campaign_id, sort);
create index campaign_lines_rfq on public.campaign_lines(quote_request_id) where quote_request_id is not null;

alter table public.orders add column if not exists buyer_project_id uuid references public.projects(id) on delete set null;

alter table public.buyer_campaigns enable row level security;
alter table public.campaign_lines enable row level security;
create policy buyer_campaigns_rw on public.buyer_campaigns for all to authenticated
  using (public.has_org_permission(buyer_org_id, 'orders.purchase'))
  with check (public.has_org_permission(buyer_org_id, 'orders.purchase')
              and (project_id is null or exists (select 1 from public.projects p where p.id = project_id and p.org_id = buyer_org_id)));
create policy campaign_lines_rw on public.campaign_lines for all to authenticated
  using (exists (select 1 from public.buyer_campaigns c where c.id = campaign_id and public.has_org_permission(c.buyer_org_id, 'orders.purchase')))
  with check (exists (select 1 from public.buyer_campaigns c where c.id = campaign_id and public.has_org_permission(c.buyer_org_id, 'orders.purchase')));

/** Lines may only point at the campaign's own requests and orders; the link columns are set by the functions below. */
create or replace function public.campaign_lines_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null and current_setting('tunnel.internal', true) is distinct from 'on' then
    if tg_op = 'INSERT' then
      new.quote_request_id := null; new.order_id := null; new.vendor_org_id := null;
    else
      new.quote_request_id := old.quote_request_id; new.order_id := old.order_id; new.vendor_org_id := old.vendor_org_id;
    end if;
  end if;
  return new;
end; $$;
create trigger campaign_lines_guard before insert or update on public.campaign_lines for each row execute function public.campaign_lines_guard();

/**
 * Send one line to the market: a quote request to the chosen business, or open to every business in the category.
 * Uses the normal quote flow, so the business answers with a real quote and the customer accepts it into an order.
 */
create or replace function public.send_campaign_line(p_line uuid, p_vendor uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare l public.campaign_lines; c public.buyer_campaigns; v_id uuid;
begin
  select * into l from public.campaign_lines where id = p_line for update;
  select * into c from public.buyer_campaigns where id = l.campaign_id;
  if l.id is null or not public.has_org_permission(c.buyer_org_id, 'orders.purchase') then raise exception 'forbidden'; end if;
  if l.quote_request_id is not null then raise exception 'already sent'; end if;
  if c.status = 'cancelled' then raise exception 'campaign cancelled'; end if;
  if p_vendor is not null then
    if p_vendor = c.buyer_org_id then raise exception 'own business'; end if;
    if not exists (select 1 from public.organizations where id = p_vendor and vendor_status = 'approved' and status = 'active') then raise exception 'vendor not available'; end if;
  end if;
  insert into public.quote_requests(buyer_org_id, buyer_user_id, category_id, target_vendor_id, title, brief, budget_max, needed_by)
  values (c.buyer_org_id, auth.uid(), l.category_id, p_vendor, left(l.title, 120),
          jsonb_build_object('description', coalesce(l.brief, l.title), 'campaign', c.name),
          l.budget, l.due_on)
  returning id into v_id;
  perform set_config('tunnel.internal', 'on', true);
  update public.campaign_lines set quote_request_id = v_id, vendor_org_id = p_vendor where id = p_line;
  perform set_config('tunnel.internal', 'off', true);
  if c.status = 'planning' then update public.buyer_campaigns set status = 'active' where id = c.id; end if;
  perform public.log_audit(c.buyer_org_id, 'campaign.line_sent', 'campaign_line', p_line::text, jsonb_build_object('request', v_id, 'vendor', p_vendor));
  return v_id;
end; $$;
revoke execute on function public.send_campaign_line(uuid, uuid) from public, anon;
grant execute on function public.send_campaign_line(uuid, uuid) to authenticated;

/** An order created from a campaign line's quote is linked back to the line (and to the campaign's project). */
create or replace function public.orders_campaign_link()
returns trigger language plpgsql security definer set search_path = public as $$
declare l public.campaign_lines; c public.buyer_campaigns;
begin
  if new.quote_id is null then return new; end if;
  select cl.* into l from public.campaign_lines cl join public.quotes q on q.request_id = cl.quote_request_id where q.id = new.quote_id limit 1;
  if l.id is null then return new; end if;
  select * into c from public.buyer_campaigns where id = l.campaign_id;
  perform set_config('tunnel.internal', 'on', true);
  update public.campaign_lines set order_id = new.id, vendor_org_id = new.vendor_org_id where id = l.id;
  perform set_config('tunnel.internal', 'off', true);
  if c.project_id is not null and new.buyer_project_id is null then
    update public.orders set buyer_project_id = c.project_id where id = new.id;
  end if;
  return new;
end; $$;
create trigger orders_campaign_link after insert on public.orders for each row execute function public.orders_campaign_link();

/** B2B: the buying business files a purchase under one of its projects (cost goes into the project's profitability). */
create or replace function public.set_order_project(p_order uuid, p_project uuid)
returns void language plpgsql security definer set search_path = public as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order;
  if o.id is null or not public.has_org_permission(o.buyer_org_id, 'orders.purchase') then raise exception 'forbidden'; end if;
  if p_project is not null and not exists (select 1 from public.projects where id = p_project and org_id = o.buyer_org_id) then raise exception 'not your project'; end if;
  update public.orders set buyer_project_id = p_project where id = p_order;
  update public.finance_entries set project_id = p_project where order_id = p_order and org_id = o.buyer_org_id and source = 'marketplace';
  perform public.log_audit(o.buyer_org_id, 'order.project', 'order', p_order::text, jsonb_build_object('project', p_project));
end; $$;
revoke execute on function public.set_order_project(uuid, uuid) from public, anon;
grant execute on function public.set_order_project(uuid, uuid) to authenticated;

-- completed purchases post the buyer's expense with its project
create or replace function public.orders_post_finance()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'completed' and old.status is distinct from 'completed' then
    insert into public.finance_entries(org_id, kind, amount, vat, entry_date, category, description, order_id, source, project_id)
    values (new.vendor_org_id, 'income', new.subtotal + new.shipping, new.vat, current_date, 'sales', 'TUNNEL ' || new.number, new.id, 'marketplace', null),
           (new.vendor_org_id, 'expense', new.commission, round(new.commission * 0.18), current_date, 'platform_fees', 'TUNNEL commission ' || new.number, new.id, 'marketplace', null),
           (new.buyer_org_id, 'expense', new.subtotal + new.shipping, new.vat, current_date, 'suppliers', 'TUNNEL ' || new.number, new.id, 'marketplace', new.buyer_project_id)
    on conflict do nothing;
  end if;
  return new;
end; $$;

/** Campaign overview for the buyer: per line, its request, quotes, order and money. */
create or replace function public.campaign_overview(p_campaign uuid)
returns table(line_id uuid, title text, category_id uuid, budget int, due_on date, depends_on uuid, vendor_org_id uuid, vendor_name text,
              quote_request_id uuid, quotes int, best_quote int, order_id uuid, order_number text, order_status public.order_status, order_total int, sort int)
language sql stable security definer set search_path = public as $$
  select l.id, l.title, l.category_id, l.budget, l.due_on, l.depends_on, l.vendor_org_id, v.name, l.quote_request_id,
         (select count(*)::int from public.quotes q where q.request_id = l.quote_request_id and q.status in ('submitted', 'accepted')),
         (select min(round(q.price * case when q.vat_exempt then 1 else 1.18 end))::int from public.quotes q where q.request_id = l.quote_request_id and q.status in ('submitted', 'accepted')),
         l.order_id, o.number, o.status, o.total, l.sort
    from public.campaign_lines l
    join public.buyer_campaigns c on c.id = l.campaign_id
    left join public.organizations v on v.id = l.vendor_org_id
    left join public.orders o on o.id = l.order_id
   where l.campaign_id = p_campaign and public.has_org_permission(c.buyer_org_id, 'orders.purchase')
   order by l.sort, l.created_at;
$$;
revoke execute on function public.campaign_overview(uuid) from public, anon;
grant execute on function public.campaign_overview(uuid) to authenticated;
revoke execute on function public.orders_campaign_link() from public, anon, authenticated;
revoke execute on function public.campaign_lines_guard() from public, anon, authenticated;
