-- M55: automatic print-file check (8.31–8.37, 8.42).
--   When the customer attaches a print file to an order, the server reads it and records a check: trim size, bleed,
--   resolution, embedded fonts and color mode, against the product's size (or the business's own file spec).
--   Both sides see it. It is advice: the business still reviews the file and the customer still approves a proof
--   before production. The business can ask for a fixed file with a note — the customer is told in the order.

alter table public.offerings add column if not exists print_spec jsonb check (print_spec is null or (jsonb_typeof(print_spec) = 'object'
  and coalesce((print_spec->>'widthMm')::numeric, 1) between 1 and 5000 and coalesce((print_spec->>'heightMm')::numeric, 1) between 1 and 5000
  and coalesce((print_spec->>'bleedMm')::numeric, 3) between 0 and 20 and coalesce((print_spec->>'minDpi')::numeric, 300) between 72 and 1200));

create table public.file_preflight (
  file_id uuid primary key references public.file_assets(id) on delete cascade,
  summary text not null check (summary in ('ok', 'warn', 'fail', 'info')),
  result jsonb not null check (jsonb_typeof(result) = 'object'),
  created_at timestamptz not null default now()
);
alter table public.file_preflight enable row level security;
create policy preflight_read on public.file_preflight for select to authenticated using (public.can_read_file(file_id));
grant select on public.file_preflight to authenticated;

/** Store the check for a print file, once, by the person who uploaded it (the app computes it on the server). */
create or replace function public.record_preflight(p_file uuid, p_summary text, p_result jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare f public.file_assets;
begin
  select * into f from public.file_assets where id = p_file;
  if f.id is null or f.uploaded_by <> auth.uid() or f.entity_type <> 'order' or f.purpose <> 'print_file' then raise exception 'forbidden'; end if;
  if f.created_at < now() - interval '10 minutes' then raise exception 'too late'; end if;
  if p_summary not in ('ok', 'warn', 'fail', 'info') or jsonb_typeof(p_result) <> 'object' or pg_column_size(p_result) > 20000 then raise exception 'invalid'; end if;
  insert into public.file_preflight(file_id, summary, result) values (p_file, p_summary, p_result) on conflict (file_id) do nothing;
end; $$;

/** The business asks the customer for a fixed print file, with a note. */
create or replace function public.request_file_fix(p_file uuid, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare f public.file_assets; o public.orders;
begin
  select * into f from public.file_assets where id = p_file and deleted_at is null;
  if f.id is null or f.entity_type <> 'order' then raise exception 'not found'; end if;
  select * into o from public.orders where id = f.entity_id;
  if not public.has_org_permission(o.vendor_org_id, 'orders.manage') then raise exception 'forbidden'; end if;
  if o.status in ('completed', 'cancelled', 'declined') then raise exception 'order closed'; end if;
  if char_length(trim(coalesce(p_note, ''))) not between 3 and 1000 then raise exception 'note required'; end if;
  insert into public.order_events(order_id, actor_id, from_status, to_status, note)
  values (o.id, auth.uid(), null, null, 'file:fix_requested:' || left(f.name, 120) || E'\n' || trim(p_note));
  perform public.email_enqueue('order.changed', o.buyer_user_id,
    jsonb_build_object('order_id', o.id, 'order_number', o.number, 'vendor_name', (select name from public.organizations where id = o.vendor_org_id),
                       'note', left(trim(p_note), 300), 'summary', left(trim(p_note), 300), 'link', '/orders/' || o.id),
    'file_fix:' || f.id || ':' || extract(epoch from now())::bigint, o.buyer_org_id);
end; $$;

revoke execute on function public.record_preflight(uuid, text, jsonb), public.request_file_fix(uuid, text) from public, anon;
grant execute on function public.record_preflight(uuid, text, jsonb), public.request_file_fix(uuid, text) to authenticated;
