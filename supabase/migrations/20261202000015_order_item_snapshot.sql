-- An order is a record: keep the option labels and brief questions as they were when the order was placed,
-- so the order still reads correctly (in every language) after the vendor edits or removes the product.
alter table public.order_items add column spec_snapshot jsonb not null default '{}';

create or replace function public.order_items_snapshot()
returns trigger language plpgsql security definer set search_path = public as $$
declare f record;
begin
  select o.config, o.brief_fields into f from public.offerings o where o.id = new.offering_id;
  new.spec_snapshot := jsonb_build_object(
    'options', coalesce(f.config -> 'options', '[]'::jsonb),
    'unit', coalesce(f.config #>> '{pricing,unit}', 'piece'),
    'brief_fields', coalesce(public.brief_for_category(new.category_id) -> 'fields', '[]'::jsonb) || coalesce(f.brief_fields, '[]'::jsonb));
  return new;
end; $$;
revoke execute on function public.order_items_snapshot() from public, anon, authenticated;
create trigger order_items_snapshot before insert on public.order_items for each row execute function public.order_items_snapshot();

-- Backfill existing items from their product (best effort; products may have changed since).
update public.order_items i set spec_snapshot = jsonb_build_object(
    'options', coalesce(o.config -> 'options', '[]'::jsonb),
    'unit', coalesce(o.config #>> '{pricing,unit}', 'piece'),
    'brief_fields', coalesce(public.brief_for_category(i.category_id) -> 'fields', '[]'::jsonb) || coalesce(o.brief_fields, '[]'::jsonb))
  from public.offerings o where o.id = i.offering_id and i.spec_snapshot = '{}';
