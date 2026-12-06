-- M69 — Files inside the brief, before ordering (9.8).
-- A customer can attach reference files while filling a product's brief. Until there is an order they are private
-- drafts (entity 'draft', keyed by the person); the brief lists them under "_files". When the order line is created the
-- files move onto the order, where the business sees them. Nobody else can read a draft.

alter type public.file_entity add value if not exists 'draft';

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
    when 'draft' then p_id = auth.uid()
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
    when 'draft' then p_id = auth.uid()
    else false
  end;
end; $$;


create or replace function public.order_items_take_brief_files()
returns trigger language plpgsql security definer set search_path = public as $$
declare buyer uuid;
begin
  if jsonb_typeof(new.brief->'_files') is distinct from 'array' then return new; end if;
  select buyer_user_id into buyer from public.orders where id = new.order_id;
  update public.file_assets set entity_type = 'order', entity_id = new.order_id, purpose = 'reference'
   where entity_type = 'draft' and entity_id = buyer and deleted_at is null
     and id in (select x::uuid from jsonb_array_elements_text(new.brief->'_files') x
                where x ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' limit 10);
  return new;
end $$;
drop trigger if exists order_items_take_brief_files on public.order_items;
create trigger order_items_take_brief_files after insert on public.order_items for each row execute function public.order_items_take_brief_files();
revoke execute on function public.order_items_take_brief_files() from public, anon, authenticated;

select public.mfa_gate_all();
