-- M67 — Inventory, variants and digital delivery (7.3, 7.9, 7.12).
-- * A product can have a stock count (null = not tracked) and variants: a combination of option values with its own
--   SKU and stock. Placing an order takes the stock (all lines or none); cancelling or declining gives it back.
-- * The product page and the cart refuse more than what is available; the business is told when something runs out.
-- * Digital products: the business attaches the files to the product; the buyer can download them once the order is
--   ready, delivered or completed — never before, and nobody else.

alter type public.file_entity add value if not exists 'offering';

create table if not exists public.offering_variants (
  id uuid primary key default gen_random_uuid(),
  offering_id uuid not null references public.offerings(id) on delete cascade,
  options jsonb not null check (jsonb_typeof(options) = 'object' and options <> '{}'::jsonb),
  sku text check (sku is null or char_length(sku) between 1 and 60),
  stock int check (stock is null or stock >= 0),
  created_at timestamptz not null default now(),
  unique (offering_id, options)
);
create unique index if not exists offering_variants_sku on public.offering_variants(offering_id, lower(sku)) where sku is not null;
alter table public.offering_variants enable row level security;
drop policy if exists offering_variants_read on public.offering_variants;
create policy offering_variants_read on public.offering_variants for select to anon, authenticated
  using (exists (select 1 from public.offerings f where f.id = offering_id
    and ((f.status = 'published' and public.is_public_vendor(f.org_id)) or public.is_org_member(f.org_id))));
drop policy if exists offering_variants_write on public.offering_variants;
create policy offering_variants_write on public.offering_variants for all to authenticated
  using (exists (select 1 from public.offerings f where f.id = offering_id and public.has_org_permission(f.org_id, 'catalog.manage')))
  with check (exists (select 1 from public.offerings f where f.id = offering_id and public.has_org_permission(f.org_id, 'catalog.manage')));
grant select on public.offering_variants to anon, authenticated;
grant insert, update, delete on public.offering_variants to authenticated;

alter table public.order_items add column if not exists stock_taken jsonb;

/** How many units can still be ordered for a selection: null = not tracked. */
create or replace function public.offering_available(p_offering uuid, p_selection jsonb default '{}'::jsonb)
returns int language sql stable security definer set search_path = public as $$
  select case when s is null and v is null then null else least(coalesce(s, v), coalesce(v, s)) end
  from (select (select stock from public.offerings where id = p_offering) s,
               (select min(x.stock) from public.offering_variants x where x.offering_id = p_offering and x.stock is not null
                  and x.options <@ coalesce(p_selection->'options', '{}'::jsonb)) v) q;
$$;
grant execute on function public.offering_available(uuid, jsonb) to anon, authenticated;

/** Placing an order line takes its units from the product and the matching variants, or fails the whole order. */
create or replace function public.order_items_take_stock()
returns trigger language plpgsql security definer set search_path = public as $$
declare qty int; s int; taken jsonb := '[]'::jsonb; v record; f record;
begin
  if new.offering_id is null then return new; end if;
  qty := greatest(1, coalesce(nullif(new.selection->>'quantity', '')::numeric, 1)::int);
  select id, org_id, title, stock into f from public.offerings where id = new.offering_id for update;
  if f.stock is not null then
    if f.stock < qty then raise exception 'out of stock: %', f.title; end if;
    update public.offerings set stock = stock - qty where id = f.id returning stock into s;
    taken := taken || jsonb_build_object('kind', 'offering', 'id', f.id, 'qty', qty);
    if s = 0 then perform public.email_enqueue_org('business.automation', f.org_id, 'catalog.manage',
      jsonb_build_object('recipe', 'out_of_stock', 'title', f.title, 'date', to_char(now() at time zone 'Asia/Jerusalem', 'DD/MM/YYYY')),
      'stock:' || f.id || ':' || now()::date); end if;
  end if;
  for v in select x.id, x.stock, x.sku from public.offering_variants x where x.offering_id = new.offering_id and x.stock is not null
             and x.options <@ coalesce(new.selection->'options', '{}'::jsonb) for update loop
    if v.stock < qty then raise exception 'out of stock: % %', f.title, coalesce(v.sku, ''); end if;
    update public.offering_variants set stock = stock - qty where id = v.id;
    taken := taken || jsonb_build_object('kind', 'variant', 'id', v.id, 'qty', qty);
    if v.stock - qty = 0 then perform public.email_enqueue_org('business.automation', f.org_id, 'catalog.manage',
      jsonb_build_object('recipe', 'out_of_stock', 'title', f.title || coalesce(' · ' || v.sku, ''), 'date', to_char(now() at time zone 'Asia/Jerusalem', 'DD/MM/YYYY')),
      'stock:' || v.id || ':' || now()::date); end if;
  end loop;
  if taken <> '[]'::jsonb then new.stock_taken := taken; end if;
  return new;
end $$;
drop trigger if exists order_items_take_stock on public.order_items;
create trigger order_items_take_stock before insert on public.order_items for each row execute function public.order_items_take_stock();

/** A cancelled or declined order gives its units back, once. */
create or replace function public.orders_return_stock()
returns trigger language plpgsql security definer set search_path = public as $$
declare i record; t jsonb;
begin
  if new.status in ('cancelled', 'declined') and old.status not in ('cancelled', 'declined') then
    for i in select id, stock_taken from public.order_items where order_id = new.id and stock_taken is not null loop
      for t in select * from jsonb_array_elements(i.stock_taken) loop
        if t->>'kind' = 'offering' then update public.offerings set stock = stock + (t->>'qty')::int where id = (t->>'id')::uuid and stock is not null;
        else update public.offering_variants set stock = stock + (t->>'qty')::int where id = (t->>'id')::uuid and stock is not null; end if;
      end loop;
      update public.order_items set stock_taken = null where id = i.id;
    end loop;
  end if;
  return new;
end $$;
drop trigger if exists orders_return_stock on public.orders;
create trigger orders_return_stock after update of status on public.orders for each row execute function public.orders_return_stock();

/** The business sets stock for the product (null = not tracked). */
create or replace function public.set_offering_stock(p_offering uuid, p_stock int)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.offerings where id = p_offering and public.has_org_permission(org_id, 'catalog.manage')) then raise exception 'forbidden'; end if;
  if p_stock is not null and p_stock < 0 then raise exception 'invalid stock'; end if;
  update public.offerings set stock = p_stock where id = p_offering;
end $$;
grant execute on function public.set_offering_stock(uuid, int) to authenticated;

-- Digital products: files attached to the product, released to the buyer with the order.
create or replace function public.digital_released(p_offering uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.order_items oi join public.orders o on o.id = oi.order_id
    where oi.offering_id = p_offering and o.status in ('ready', 'shipped', 'delivered', 'completed')
      and (o.buyer_user_id = auth.uid() or public.has_org_permission(o.buyer_org_id, 'orders.purchase')));
$$;
grant execute on function public.digital_released(uuid) to authenticated;

create or replace function public.can_access_entity(p_type public.file_entity, p_id uuid)
returns boolean language plpgsql stable security definer set search_path = public as $$
begin
  return case p_type::text
    when 'order' then public.can_see_order(p_id)
    when 'project' then public.can_see_project(p_id)
    when 'ticket' then public.can_see_ticket(p_id)
    when 'conversation' then public.in_conversation(p_id)
    when 'vendor_application' then exists (select 1 from public.vendor_applications a where a.id = p_id
        and (public.has_org_permission(a.org_id, 'vendor.manage') or public.is_platform_staff(array['admin','support']::public.platform_role[])))
    when 'brand' then exists (select 1 from public.client_brands b where b.id = p_id and (
        (b.contact_id is null and public.is_org_member(b.org_id)) or public.has_org_permission(b.org_id, 'brand.manage')
        or public.has_org_permission(b.org_id, 'clients.view') or public.has_org_permission(b.org_id, 'projects.view')))
    when 'team_channel' then public.can_see_team_channel(p_id)
    when 'offering' then exists (select 1 from public.offerings f where f.id = p_id and public.has_org_permission(f.org_id, 'catalog.manage'))
        or public.digital_released(p_id)
    else false
  end;
end; $$;

create or replace function public.can_attach_file(p_org uuid, p_type public.file_entity, p_id uuid)
returns boolean language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_org_member(p_org) then return false; end if;
  return case p_type::text
    when 'order' then exists (select 1 from public.orders o where o.id = p_id and o.status not in ('declined','cancelled')
        and ((o.buyer_org_id = p_org and (public.has_org_permission(p_org, 'orders.purchase') or o.buyer_user_id = auth.uid()))
          or (o.vendor_org_id = p_org and public.has_org_permission(p_org, 'orders.manage'))))
    when 'project' then exists (select 1 from public.projects p where p.id = p_id and p.org_id = p_org) and public.can_see_project(p_id)
    when 'ticket' then public.can_see_ticket(p_id)
    when 'conversation' then exists (select 1 from public.conversation_orgs c where c.conversation_id = p_id and c.org_id = p_org)
    when 'vendor_application' then exists (select 1 from public.vendor_applications a where a.id = p_id and a.org_id = p_org
        and a.status in ('pending','needs_info') and public.has_org_permission(p_org, 'vendor.manage'))
    when 'brand' then exists (select 1 from public.client_brands b where b.id = p_id and b.org_id = p_org
        and (public.has_org_permission(p_org, 'brand.manage') or (b.contact_id is not null and public.has_org_permission(p_org, 'clients.manage'))))
    when 'team_channel' then exists (select 1 from public.team_channels c where c.id = p_id and c.org_id = p_org and c.archived_at is null)
        and public.can_see_team_channel(p_id)
    when 'offering' then exists (select 1 from public.offerings f where f.id = p_id and f.org_id = p_org and f.kind = 'digital')
        and public.has_org_permission(p_org, 'catalog.manage')
    else false
  end;
end; $$;

revoke execute on function public.order_items_take_stock() from public, anon, authenticated;
revoke execute on function public.orders_return_stock() from public, anon, authenticated;

select public.mfa_gate_all();
