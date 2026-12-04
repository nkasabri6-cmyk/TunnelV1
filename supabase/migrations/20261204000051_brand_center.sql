-- M51: Brand center and review photos.
--   Brand center (17.1–17.4): every workspace keeps its own brand (and agencies keep one per client, from M43):
--   colors, fonts, tone of voice, guidelines and files — logos, fonts, images, videos, documents — in the private file
--   store. A buyer shares chosen brand files with the business on an order, once, instead of sending them again; the
--   business sees exactly those files, nothing else of the brand.
--   Review photos (21.4): the reviewer adds up to 4 photos of the result to their review (public, like the review).

-- ---------------------------------------------------------------------------
-- 1. File store: new entity kinds and font files
-- ---------------------------------------------------------------------------
alter type public.file_entity add value if not exists 'brand';
alter type public.file_entity add value if not exists 'team_channel';   -- used by M52 (team chat)

do $$ begin
  if exists (select 1 from pg_tables where schemaname = 'storage' and tablename = 'buckets') then
    update storage.buckets set allowed_mime_types = (
      select array(select distinct unnest(allowed_mime_types || array['font/ttf', 'font/otf', 'font/woff', 'font/woff2'])))
     where id = 'files';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Brands: the workspace's own brand(s) next to client brands
-- ---------------------------------------------------------------------------
alter table public.client_brands alter column contact_id drop not null;
alter table public.client_brands
  add column if not exists fonts text[] not null default '{}' check (cardinality(fonts) <= 6),
  add column if not exists guidelines text check (guidelines is null or char_length(guidelines) <= 4000),
  add column if not exists updated_at timestamptz not null default now();
create unique index if not exists client_brands_own_name on public.client_brands(org_id, name) where contact_id is null;

create or replace function public.client_brands_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if tg_op = 'UPDATE' then new.org_id := old.org_id; new.contact_id := old.contact_id; new.updated_at := now(); end if;
  if new.contact_id is not null and not exists (select 1 from public.contacts x where x.id = new.contact_id and x.org_id = new.org_id) then
    raise exception 'contact belongs to another workspace';
  end if;
  foreach c in array new.colors loop
    if c !~ '^#[0-9A-Fa-f]{6}$' then raise exception 'invalid color'; end if;
  end loop;
  foreach c in array new.fonts loop
    if char_length(trim(c)) not between 1 and 60 then raise exception 'invalid font'; end if;
  end loop;
  return new;
end; $$;

drop policy if exists cb_read on public.client_brands;
drop policy if exists cb_write on public.client_brands;
create policy cb_read on public.client_brands for select to authenticated using (
  (contact_id is null and public.is_org_member(org_id))
  or public.has_org_permission(org_id, 'brand.manage') or public.has_org_permission(org_id, 'clients.view') or public.has_org_permission(org_id, 'projects.view'));
create policy cb_write on public.client_brands for all to authenticated
  using (public.has_org_permission(org_id, 'brand.manage') or (contact_id is not null and public.has_org_permission(org_id, 'clients.manage')))
  with check (public.has_org_permission(org_id, 'brand.manage') or (contact_id is not null and public.has_org_permission(org_id, 'clients.manage')));

-- ---------------------------------------------------------------------------
-- 3. Sharing brand files on an order
-- ---------------------------------------------------------------------------
create table public.brand_file_shares (
  file_id uuid not null references public.file_assets(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  shared_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  primary key (file_id, order_id)
);
create index brand_file_shares_order on public.brand_file_shares(order_id);
alter table public.brand_file_shares enable row level security;
create policy brand_shares_read on public.brand_file_shares for select to authenticated using (public.can_see_order(order_id));

/** Share brand files with the business on an order (buyer side, files of the buyer's own brands only). */
create or replace function public.share_brand_files(p_order uuid, p_files uuid[], p_share boolean default true)
returns int language plpgsql security definer set search_path = public as $$
declare o public.orders; n int := 0;
begin
  select * into o from public.orders where id = p_order;
  if o.id is null or o.status in ('declined', 'cancelled')
     or not (public.has_org_permission(o.buyer_org_id, 'orders.purchase') or o.buyer_user_id = auth.uid()) then
    raise exception 'forbidden';
  end if;
  if cardinality(coalesce(p_files, '{}')) = 0 or cardinality(p_files) > 50 then raise exception 'invalid files'; end if;
  if exists (select 1 from unnest(p_files) f(id) where not exists (
      select 1 from public.file_assets a join public.client_brands b on b.id = a.entity_id
       where a.id = f.id and a.entity_type = 'brand' and a.deleted_at is null and b.org_id = o.buyer_org_id)) then
    raise exception 'not a brand file of this workspace';
  end if;
  if p_share then
    insert into public.brand_file_shares(file_id, order_id, shared_by) select f, p_order, auth.uid() from unnest(p_files) f on conflict do nothing;
    get diagnostics n = row_count;
    if n > 0 then
      insert into public.order_events(order_id, actor_id, from_status, to_status, note) values (p_order, auth.uid(), null, null, 'brand_files:' || n);
    end if;
  else
    delete from public.brand_file_shares where order_id = p_order and file_id = any(p_files);
    get diagnostics n = row_count;
  end if;
  return n;
end; $$;

-- ---------------------------------------------------------------------------
-- 4. Who sees and attaches files: the brand kind (M52 adds team channels)
-- ---------------------------------------------------------------------------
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
    else false
  end;
end; $$;

/** One place that decides whether a stored file may be read: through its entity, or shared on an order you can see. */
create or replace function public.can_read_file(p_file uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.file_assets f where f.id = p_file and f.deleted_at is null
    and public.file_released(f.id, f.org_id)          -- outdoor installation photos stay hidden until approved (M26)
    and (public.can_access_entity(f.entity_type, f.entity_id)
         or exists (select 1 from public.brand_file_shares s where s.file_id = f.id and public.can_see_order(s.order_id))));
$$;

drop policy if exists files_read on public.file_assets;
create policy files_read on public.file_assets for select to authenticated using (deleted_at is null and public.file_released(id, org_id) and (
  public.can_access_entity(entity_type, entity_id)
  or exists (select 1 from public.brand_file_shares s where s.file_id = file_assets.id and public.can_see_order(s.order_id))));

do $$ begin
  if exists (select 1 from pg_tables where schemaname = 'storage' and tablename = 'objects') then
    execute 'drop policy if exists files_read on storage.objects';
    execute $p$create policy files_read on storage.objects for select to authenticated
      using (bucket_id = 'files' and (owner_id = auth.uid()::text
        or exists (select 1 from public.file_assets f where f.path = objects.name and public.can_read_file(f.id))))$p$;
    -- The earlier versions of these two policies wrote `f.path = name`, which Postgres binds to file_assets.name (the
    -- display name), not to the stored object's name: reads by anyone but the uploader failed, and an uploader could
    -- delete the object behind a registered file. Both now compare with objects.name.
    execute 'drop policy if exists files_delete_unregistered on storage.objects';
    execute $p$create policy files_delete_unregistered on storage.objects for delete to authenticated
      using (bucket_id = 'files' and owner_id = auth.uid()::text and not exists (select 1 from public.file_assets f where f.path = objects.name))$p$;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Review photos (public, up to 4, in the reviewer's workspace folder)
-- ---------------------------------------------------------------------------
alter table public.reviews add column if not exists photos text[] not null default '{}' check (cardinality(photos) <= 4);

create or replace function public.set_review_photos(p_review uuid, p_photos text[])
returns void language plpgsql security definer set search_path = public as $$
declare r public.reviews; p text;
begin
  select * into r from public.reviews where id = p_review;
  if r.id is null or r.author_id <> auth.uid() then raise exception 'forbidden'; end if;
  if r.created_at < now() - interval '30 days' then raise exception 'too late'; end if;
  if cardinality(coalesce(p_photos, '{}')) > 4 then raise exception 'too many photos'; end if;
  foreach p in array coalesce(p_photos, '{}') loop
    if p !~ ('^' || r.buyer_org_id::text || '/reviews/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$') then raise exception 'invalid photo path'; end if;
  end loop;
  update public.reviews set photos = coalesce(p_photos, '{}') where id = p_review;
end; $$;

do $$ begin
  if exists (select 1 from pg_tables where schemaname = 'storage' and tablename = 'objects') then
    execute 'drop policy if exists review_photos_upload on storage.objects';
    execute $p$create policy review_photos_upload on storage.objects for insert to authenticated
      with check (bucket_id = 'portfolio' and (storage.foldername(name))[2] = 'reviews' and public.is_org_member(((storage.foldername(name))[1])::uuid))$p$;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke execute on function public.share_brand_files(uuid, uuid[], boolean), public.can_read_file(uuid),
  public.set_review_photos(uuid, text[]), public.client_brands_guard() from public, anon;
grant execute on function public.share_brand_files(uuid, uuid[], boolean), public.can_read_file(uuid), public.set_review_photos(uuid, text[]) to authenticated;
grant select on public.brand_file_shares to authenticated;
