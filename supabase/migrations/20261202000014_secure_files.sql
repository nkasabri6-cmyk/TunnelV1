-- Secure files: a private bucket, a registry linking every file to what it belongs to, and access decided by the database.
-- Files are stored as files/<org_id>/<uuid>-<name>; nobody reads an object unless the registry row says they may.

create type public.file_entity as enum ('order', 'project', 'ticket', 'conversation', 'vendor_application');
create type public.file_purpose as enum ('general', 'print_file', 'reference', 'deliverable', 'proof', 'evidence', 'document');

create table public.file_assets (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,   -- uploader's workspace (owns the folder)
  entity_type public.file_entity not null,
  entity_id uuid not null,
  bucket text not null default 'files' check (bucket = 'files'),
  path text not null unique check (char_length(path) <= 300),
  name text not null check (char_length(name) between 1 and 200),
  mime text not null check (char_length(mime) <= 120),
  size bigint not null check (size > 0 and size <= 104857600),
  purpose public.file_purpose not null default 'general',
  note text check (note is null or char_length(note) <= 500),
  uploaded_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (path ~ ('^' || org_id::text || '/[0-9a-f-]{36}-[^/]{1,200}$'))
);
create index file_assets_entity_idx on public.file_assets(entity_type, entity_id, created_at desc);

-- Who can see things attached to an entity.
create or replace function public.can_access_entity(p_type public.file_entity, p_id uuid)
returns boolean language plpgsql stable security definer set search_path = public as $$
begin
  return case p_type
    when 'order' then public.can_see_order(p_id)
    when 'project' then public.can_see_project(p_id)
    when 'ticket' then public.can_see_ticket(p_id)
    when 'conversation' then public.in_conversation(p_id)
    when 'vendor_application' then exists (select 1 from public.vendor_applications a where a.id = p_id
        and (public.has_org_permission(a.org_id, 'vendor.manage') or public.is_platform_staff(array['admin','support']::public.platform_role[])))
  end;
end; $$;

-- Who can attach a file to an entity, and from which of their workspaces.
create or replace function public.can_attach_file(p_org uuid, p_type public.file_entity, p_id uuid)
returns boolean language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_org_member(p_org) then return false; end if;
  return case p_type
    when 'order' then exists (select 1 from public.orders o where o.id = p_id and o.status not in ('declined','cancelled')
        and ((o.buyer_org_id = p_org and (public.has_org_permission(p_org, 'orders.purchase') or o.buyer_user_id = auth.uid()))
          or (o.vendor_org_id = p_org and public.has_org_permission(p_org, 'orders.manage'))))
    when 'project' then exists (select 1 from public.projects p where p.id = p_id and p.org_id = p_org) and public.can_see_project(p_id)
    when 'ticket' then public.can_see_ticket(p_id)
    when 'conversation' then exists (select 1 from public.conversation_orgs c where c.conversation_id = p_id and c.org_id = p_org)
    when 'vendor_application' then exists (select 1 from public.vendor_applications a where a.id = p_id and a.org_id = p_org
        and a.status in ('pending','needs_info') and public.has_org_permission(p_org, 'vendor.manage'))
  end;
end; $$;

alter table public.file_assets enable row level security;
create policy files_read on public.file_assets for select to authenticated
  using (deleted_at is null and public.can_access_entity(entity_type, entity_id));

-- Registers an uploaded object. The object must exist, be inside the workspace folder and be owned by the caller.
create or replace function public.register_file(p_org uuid, p_type public.file_entity, p_entity uuid, p_path text, p_name text,
                                                p_mime text, p_size bigint, p_purpose public.file_purpose default 'general', p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid; found_obj boolean;
begin
  if auth.uid() is null then raise exception 'auth required'; end if;
  if not public.can_attach_file(p_org, p_type, p_entity) then raise exception 'forbidden'; end if;
  if split_part(p_path, '/', 1) <> p_org::text then raise exception 'path outside workspace folder'; end if;
  if exists (select 1 from pg_tables where schemaname = 'storage' and tablename = 'objects') then
    execute 'select exists (select 1 from storage.objects where bucket_id = $1 and name = $2 and owner_id = $3)'
      into found_obj using 'files', p_path, auth.uid()::text;
    if not found_obj then raise exception 'upload not found'; end if;
  end if;
  -- buyers may only send print files/references; proofs and deliverables come from the vendor
  if p_type = 'order' and p_purpose in ('proof', 'deliverable')
     and not exists (select 1 from public.orders o where o.id = p_entity and o.vendor_org_id = p_org) then
    raise exception 'only the vendor can attach proofs and deliverables';
  end if;
  insert into public.file_assets(org_id, entity_type, entity_id, path, name, mime, size, purpose, note, uploaded_by)
  values (p_org, p_type, p_entity, p_path, left(trim(p_name), 200), p_mime, p_size, p_purpose, nullif(trim(p_note), ''), auth.uid())
  returning id into v;
  if p_type = 'order' then
    insert into public.order_events(order_id, actor_id, from_status, to_status, note)
    select o.id, auth.uid(), null, null, 'file:' || p_purpose::text || ':' || left(trim(p_name), 120) from public.orders o where o.id = p_entity;
  end if;
  return v;
end; $$;

-- Soft-removes a file: the uploader, or a manager of the uploader's workspace.
create or replace function public.remove_file(p_file uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.file_assets set deleted_at = now()
   where id = p_file and deleted_at is null and (uploaded_by = auth.uid() or public.has_org_permission(org_id, 'org.manage'));
  if not found then raise exception 'forbidden'; end if;
end; $$;

-- Private bucket and object policies (on a real Supabase project / local Storage; skipped on plain Postgres).
do $$ begin
  if exists (select 1 from pg_tables where schemaname = 'storage' and tablename = 'buckets') then
    insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
    values ('files', 'files', false, 104857600, array[
      'application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/tiff', 'image/svg+xml',
      'application/postscript', 'image/vnd.adobe.photoshop', 'application/zip', 'application/x-zip-compressed',
      'video/mp4', 'video/quicktime', 'audio/mpeg', 'audio/wav', 'text/plain', 'text/csv',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation'])
    on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
    -- upload only into a folder of a workspace you belong to
    execute $p$create policy files_upload on storage.objects for insert to authenticated
      with check (bucket_id = 'files' and public.is_org_member(((storage.foldername(name))[1])::uuid))$p$;
    -- read: your own just-uploaded object (for the content check), or a registered file you may access
    execute $p$create policy files_read on storage.objects for select to authenticated
      using (bucket_id = 'files' and (owner_id = auth.uid()::text
        or exists (select 1 from public.file_assets f where f.path = name and f.deleted_at is null and public.can_access_entity(f.entity_type, f.entity_id))))$p$;
    -- delete: only your own object that was never registered (failed content check)
    execute $p$create policy files_delete_unregistered on storage.objects for delete to authenticated
      using (bucket_id = 'files' and owner_id = auth.uid()::text and not exists (select 1 from public.file_assets f where f.path = name))$p$;
  end if;
end $$;

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('can_access_entity', 'can_attach_file', 'register_file', 'remove_file')
  loop execute format('revoke execute on function %s from public, anon, authenticated', f); end loop;
end $$;
grant execute on function public.can_access_entity(public.file_entity, uuid) to authenticated;
grant execute on function public.can_attach_file(uuid, public.file_entity, uuid) to authenticated;
grant execute on function public.register_file(uuid, public.file_entity, uuid, text, text, text, bigint, public.file_purpose, text) to authenticated;
grant execute on function public.remove_file(uuid) to authenticated;
