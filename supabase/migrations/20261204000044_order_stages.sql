-- M44: order stages per field. Every marketplace order gets a field (print, design, photo/video, social & marketing,
-- signage, events, outdoor or general) from its first item's category, and moves through that field's own stages.
-- Stages sit on top of the existing order statuses: moving to a stage advances the status with the same transitions as
-- before (never backwards, and only the customer completes an order). Each stage says who the order is waiting on.

create table public.order_flow_stages (
  field text not null check (field in ('print', 'design', 'photo_video', 'social', 'signage', 'events', 'outdoor', 'general')),
  key text not null check (key ~ '^[a-z_]{2,30}$'),
  sort int not null,
  status public.order_status not null,
  waiting_on text check (waiting_on in ('vendor', 'customer')),
  primary key (field, key),
  unique (field, sort)
);
alter table public.order_flow_stages enable row level security;
create policy flow_read on public.order_flow_stages for select to anon, authenticated using (true);
grant select on public.order_flow_stages to anon, authenticated;

insert into public.order_flow_stages(field, key, sort, status, waiting_on) values
  ('print', 'received', 1, 'pending_vendor', 'vendor'), ('print', 'awaiting_file', 2, 'accepted', 'customer'), ('print', 'file_check', 3, 'accepted', 'vendor'),
  ('print', 'awaiting_approval', 4, 'accepted', 'customer'), ('print', 'in_production', 5, 'in_production', 'vendor'), ('print', 'quality_check', 6, 'in_production', 'vendor'),
  ('print', 'ready', 7, 'ready', null), ('print', 'shipped', 8, 'shipped', null), ('print', 'delivered', 9, 'delivered', 'customer'), ('print', 'completed', 10, 'completed', null),

  ('design', 'received', 1, 'pending_vendor', 'vendor'), ('design', 'brief_received', 2, 'accepted', 'vendor'), ('design', 'started', 3, 'in_production', 'vendor'),
  ('design', 'sketch', 4, 'in_production', 'vendor'), ('design', 'feedback', 5, 'in_production', 'customer'), ('design', 'revisions', 6, 'in_production', 'vendor'),
  ('design', 'approved', 7, 'ready', 'vendor'), ('design', 'delivered', 8, 'delivered', 'customer'), ('design', 'completed', 9, 'completed', null),

  ('photo_video', 'received', 1, 'pending_vendor', 'vendor'), ('photo_video', 'booked', 2, 'accepted', 'vendor'), ('photo_video', 'preproduction', 3, 'accepted', 'customer'),
  ('photo_video', 'shoot', 4, 'in_production', 'vendor'), ('photo_video', 'editing', 5, 'in_production', 'vendor'), ('photo_video', 'review', 6, 'in_production', 'customer'),
  ('photo_video', 'revisions', 7, 'in_production', 'vendor'), ('photo_video', 'delivered', 8, 'delivered', 'customer'), ('photo_video', 'completed', 9, 'completed', null),

  ('social', 'received', 1, 'pending_vendor', 'vendor'), ('social', 'onboarding', 2, 'accepted', 'customer'), ('social', 'planning', 3, 'in_production', 'vendor'),
  ('social', 'creating', 4, 'in_production', 'vendor'), ('social', 'client_review', 5, 'in_production', 'customer'), ('social', 'live', 6, 'delivered', 'customer'),
  ('social', 'completed', 7, 'completed', null),

  ('signage', 'received', 1, 'pending_vendor', 'vendor'), ('signage', 'measurement', 2, 'accepted', 'vendor'), ('signage', 'design', 3, 'accepted', 'vendor'),
  ('signage', 'approval', 4, 'accepted', 'customer'), ('signage', 'production', 5, 'in_production', 'vendor'), ('signage', 'installation', 6, 'in_production', 'vendor'),
  ('signage', 'installed', 7, 'delivered', 'customer'), ('signage', 'completed', 8, 'completed', null),

  ('events', 'received', 1, 'pending_vendor', 'vendor'), ('events', 'planning', 2, 'accepted', 'vendor'), ('events', 'suppliers', 3, 'accepted', 'vendor'),
  ('events', 'production', 4, 'in_production', 'vendor'), ('events', 'event_day', 5, 'in_production', 'vendor'), ('events', 'wrap_up', 6, 'delivered', 'customer'),
  ('events', 'completed', 7, 'completed', null),

  ('outdoor', 'received', 1, 'pending_vendor', 'vendor'), ('outdoor', 'booked', 2, 'accepted', 'customer'), ('outdoor', 'artwork_check', 3, 'accepted', 'vendor'),
  ('outdoor', 'printing', 4, 'in_production', 'vendor'), ('outdoor', 'installation', 5, 'in_production', 'vendor'), ('outdoor', 'live', 6, 'delivered', 'customer'),
  ('outdoor', 'completed', 7, 'completed', null),

  ('general', 'received', 1, 'pending_vendor', 'vendor'), ('general', 'accepted', 2, 'accepted', 'vendor'), ('general', 'in_progress', 3, 'in_production', 'vendor'),
  ('general', 'ready', 4, 'ready', null), ('general', 'shipped', 5, 'shipped', null), ('general', 'delivered', 6, 'delivered', 'customer'), ('general', 'completed', 7, 'completed', null);

alter table public.orders add column if not exists field text check (field is null or field in ('print', 'design', 'photo_video', 'social', 'signage', 'events', 'outdoor', 'general'));
alter table public.orders add column if not exists stage text;

create or replace function public.status_rank(p public.order_status)
returns int language sql immutable set search_path = '' as $$
  select case p::text when 'pending_vendor' then 0 when 'accepted' then 1 when 'in_production' then 2 when 'ready' then 3
    when 'shipped' then 4 when 'delivered' then 5 when 'completed' then 6 else -1 end;
$$;

/** The field of a category: its root category decides. */
create or replace function public.field_of_category(p_category uuid)
returns text language sql stable security definer set search_path = public as $$
  with recursive up as (select id, parent_id, slug from public.categories where id = p_category
                        union all select c.id, c.parent_id, c.slug from public.categories c join up on c.id = up.parent_id)
  select case (select slug from up where parent_id is null limit 1)
    when 'print' then 'print' when 'packaging' then 'print' when 'promo-products' then 'print'
    when 'graphic-design' then 'design' when 'web-digital' then 'design' when 'templates-assets' then 'design' when 'ai-creative' then 'design' when 'strategy' then 'design' when 'content' then 'design'
    when 'photography' then 'photo_video' when 'video-production' then 'photo_video' when 'audio-music' then 'photo_video'
    when 'social-media' then 'social' when 'digital-marketing' then 'social' when 'influencers' then 'social' when 'direct-marketing' then 'social'
    when 'signage' then 'signage' when 'events' then 'events'
    else 'general' end;
$$;

-- the first item decides the field (outdoor orders are always 'outdoor'); the stage starts at the first stage of the current status
create or replace function public.order_items_set_field()
returns trigger language plpgsql security definer set search_path = public as $$
declare o public.orders; v_field text;
begin
  select * into o from public.orders where id = new.order_id;
  if o.field is not null then return new; end if;
  v_field := case when o.source = 'outdoor' then 'outdoor' else coalesce(public.field_of_category(new.category_id), 'general') end;
  update public.orders set field = v_field,
    stage = (select key from public.order_flow_stages where field = v_field and status = o.status order by sort limit 1)
  where id = o.id;
  return new;
end; $$;
create trigger order_items_set_field after insert on public.order_items for each row execute function public.order_items_set_field();

-- when the status changes the old way (status buttons, payments, the customer completing), the stage follows
create or replace function public.orders_stage_sync()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.field is null then return new; end if;
  if new.status in ('declined', 'cancelled') then return new; end if;
  if new.stage is null or not exists (select 1 from public.order_flow_stages s where s.field = new.field and s.key = new.stage and s.status = new.status) then
    new.stage := (select key from public.order_flow_stages where field = new.field and status = new.status order by sort limit 1);
  end if;
  return new;
end; $$;
create trigger orders_stage_sync before update of status, stage on public.orders for each row execute function public.orders_stage_sync();

/** Move an order to a stage of its field. Advances the status through the normal transitions; never backwards. */
create or replace function public.set_order_stage(p_order uuid, p_stage text, p_note text default null)
returns text language plpgsql security definer set search_path = public as $$
declare o public.orders; s public.order_flow_stages; v_cur public.order_status; v_next public.order_status; v_guard int := 0;
begin
  select * into o from public.orders where id = p_order;
  if o.id is null or not public.has_org_permission(o.vendor_org_id, 'orders.manage') then raise exception 'forbidden'; end if;
  if o.field is null then raise exception 'no stages for this order'; end if;
  if o.status in ('pending_vendor', 'declined', 'cancelled', 'completed') then raise exception 'order is not in progress'; end if;
  select * into s from public.order_flow_stages where field = o.field and key = p_stage;
  if s.key is null then raise exception 'unknown stage'; end if;
  if s.status in ('completed', 'pending_vendor') then raise exception 'stage is set by the customer'; end if;
  if public.status_rank(s.status) < public.status_rank(o.status) then raise exception 'cannot go back'; end if;
  if s.status = 'shipped' and o.fulfillment <> 'shipping' then raise exception 'not a shipping order'; end if;
  v_cur := o.status;
  while public.status_rank(v_cur) < public.status_rank(s.status) and v_guard < 6 loop
    v_next := case v_cur when 'accepted' then 'in_production' when 'in_production' then 'ready'
                when 'ready' then case when s.status = 'shipped' then 'shipped' else 'delivered' end
                when 'shipped' then 'delivered' end;
    perform public.transition_order(p_order, v_next, null);
    v_cur := v_next; v_guard := v_guard + 1;
  end loop;
  update public.orders set stage = s.key where id = p_order;
  insert into public.order_events(order_id, actor_id, note)
  values (p_order, auth.uid(), 'stage:' || s.key || coalesce(E'\n' || nullif(left(trim(coalesce(p_note, '')), 500), ''), ''));
  return s.key;
end; $$;

/** The stages of an order with where it stands — for both sides of the order. */
create or replace function public.order_stages(p_order uuid)
returns table(key text, sort int, status public.order_status, waiting_on text, state text)
language sql stable security definer set search_path = public as $$
  with o as (select * from public.orders where id = p_order and public.can_see_order(p_order)),
  cur as (select s.sort from public.order_flow_stages s, o where s.field = o.field and s.key = o.stage)
  select s.key, s.sort, s.status, s.waiting_on,
         case when o.status in ('declined', 'cancelled') then 'stopped'
              when s.sort < (select sort from cur) then 'done' when s.sort = (select sort from cur) then 'current' else 'next' end
  from public.order_flow_stages s, o where s.field = o.field order by s.sort;
$$;

-- backfill existing orders (demo and any present orders): field from the first item, stage from the status
update public.orders o set field = case when o.source = 'outdoor' then 'outdoor' else coalesce((
    select public.field_of_category(i.category_id) from public.order_items i where i.order_id = o.id order by i.id limit 1), 'general') end
where o.field is null;
update public.orders o set stage = (select key from public.order_flow_stages s where s.field = o.field and s.status = o.status order by sort limit 1)
where o.stage is null and o.status not in ('declined', 'cancelled');

revoke execute on function public.order_items_set_field() from public, anon, authenticated;
revoke execute on function public.orders_stage_sync() from public, anon, authenticated;
revoke execute on function public.field_of_category(uuid) from public, anon;
revoke execute on function public.set_order_stage(uuid, text, text) from public, anon;
revoke execute on function public.order_stages(uuid) from public, anon;
grant execute on function public.field_of_category(uuid) to authenticated;
grant execute on function public.set_order_stage(uuid, text, text) to authenticated;
grant execute on function public.order_stages(uuid) to authenticated;
grant execute on function public.status_rank(public.order_status) to authenticated;
