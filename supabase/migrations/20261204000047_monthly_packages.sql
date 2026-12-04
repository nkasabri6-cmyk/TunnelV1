-- M47: monthly service packages (social media, digital marketing, retainers) in the marketplace. A subscription product
-- states what each month includes, the minimum period, the cancellation notice, what costs extra, and whether an ad
-- budget is needed — that budget is never part of the price, the order or TUNNEL's commission. When the business accepts
-- such an order, it becomes a service plan for that client in the business's client center, for the months ordered.
-- Renewing is the customer's choice (order again); automatic charging waits for a payment provider.

alter table public.offerings add column if not exists package_terms jsonb;

create or replace function public.offerings_package_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare t jsonb := new.package_terms; it jsonb; n int := 0;
begin
  if t is null then return new; end if;
  if new.kind <> 'subscription' then raise exception 'package terms are for monthly packages'; end if;
  if jsonb_typeof(t) <> 'object' or jsonb_typeof(t->'items') <> 'array' or jsonb_array_length(t->'items') not between 1 and 15 then raise exception 'invalid package terms'; end if;
  for it in select * from jsonb_array_elements(t->'items') loop
    n := n + 1;
    if char_length(coalesce(it->>'label', '')) not between 1 and 80 or jsonb_typeof(it->'qty') <> 'number' or (it->>'qty')::numeric <= 0 then raise exception 'invalid package item'; end if;
  end loop;
  if coalesce((t->>'min_months')::int, 1) not between 1 and 24 or coalesce((t->>'notice_days')::int, 0) not between 0 and 90 then raise exception 'invalid package period'; end if;
  if char_length(coalesce(t->>'extras', '')) > 500 or char_length(coalesce(t->>'ad_budget_note', '')) > 300 then raise exception 'invalid package text'; end if;
  if coalesce(t->>'ad_budget', 'none') not in ('none', 'required', 'optional') then raise exception 'invalid ad budget'; end if;
  return new;
end; $$;
drop trigger if exists offerings_package_guard on public.offerings;
create trigger offerings_package_guard before insert or update of package_terms, kind on public.offerings for each row execute function public.offerings_package_guard();

-- the service plan created from a package order
alter table public.service_plans add column if not exists order_id uuid references public.orders(id) on delete set null;
create unique index if not exists service_plans_order_once on public.service_plans(order_id) where order_id is not null;

/** When a package order is accepted, open (or find) the client and create the service plan for the months ordered. */
create or replace function public.orders_package_plan()
returns trigger language plpgsql security definer set search_path = public as $$
declare i record; v_client uuid; v_buyer text; v_start date; v_n int := 0;
begin
  if new.status <> 'accepted' or old.status <> 'pending_vendor' then return new; end if;
  for i in select it.title, it.selection, it.price, f.package_terms, f.title as product from public.order_items it join public.offerings f on f.id = it.offering_id
           where it.order_id = new.id and f.kind = 'subscription' and f.package_terms is not null loop
    if v_client is null then
      select id into v_client from public.contacts where org_id = new.vendor_org_id and linked_org_id = new.buyer_org_id and not archived limit 1;
      if v_client is null then
        select name into v_buyer from public.organizations where id = new.buyer_org_id;
        insert into public.contacts(org_id, kind, name, source, linked_org_id, created_by)
        values (new.vendor_org_id, 'client', coalesce(v_buyer, 'TUNNEL'), 'marketplace', new.buyer_org_id, null) returning id into v_client;
      end if;
    end if;
    v_start := date_trunc('month', (now() at time zone 'Asia/Jerusalem'))::date;
    insert into public.service_plans(org_id, contact_id, title, monthly_fee, items, starts_on, ends_on, order_id, created_by)
    select new.vendor_org_id, v_client, left(i.product, 120),
           round(i.price::numeric / greatest(coalesce((i.selection->>'quantity')::int, 1), 1))::int,
           (select jsonb_agg(jsonb_build_object('key', 'i' || o, 'label', left(x->>'label', 80), 'qty', (x->>'qty')::numeric)) from jsonb_array_elements(i.package_terms->'items') with ordinality as t(x, o)),
           v_start, (v_start + make_interval(months => greatest(coalesce((i.selection->>'quantity')::int, 1), 1)) - interval '1 day')::date, new.id, null
    on conflict do nothing;
    v_n := v_n + 1;
  end loop;
  if v_n > 0 then perform public.log_client_event(new.vendor_org_id, v_client, 'package_started:' || new.number); end if;
  return new;
end; $$;
drop trigger if exists orders_package_plan on public.orders;
create trigger orders_package_plan after update of status on public.orders for each row execute function public.orders_package_plan();

revoke execute on function public.offerings_package_guard() from public, anon, authenticated;
revoke execute on function public.orders_package_plan() from public, anon, authenticated;
