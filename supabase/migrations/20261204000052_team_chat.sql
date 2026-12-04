-- M52: internal team chat (12.24, 19.4, 19.5, X10.18, X10.19, Y4.8).
--   Every workspace has a general channel for all its members, topic channels, and one channel per project that only
--   the project's people see. Messages carry text and files (the private file store; images show inline). Unread
--   counts per person. Realtime delivery where Supabase Realtime exists.

create table public.team_channels (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  kind text not null default 'topic' check (kind in ('general', 'topic', 'project')),
  name text not null check (char_length(name) between 1 and 60),
  project_id uuid unique references public.projects(id) on delete cascade,
  created_by uuid references public.profiles(id),
  archived_at timestamptz,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  check ((kind = 'project') = (project_id is not null))
);
create unique index team_channels_general on public.team_channels(org_id) where kind = 'general';
create unique index team_channels_name on public.team_channels(org_id, lower(name)) where kind = 'topic' and archived_at is null;

create table public.team_messages (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references public.team_channels(id) on delete cascade,
  sender_id uuid not null references public.profiles(id),
  body text check (body is null or char_length(body) between 1 and 4000),
  file_id uuid references public.file_assets(id) on delete set null,
  created_at timestamptz not null default now(),
  check (body is not null or file_id is not null)
);
create index team_messages_channel on public.team_messages(channel_id, created_at);

create table public.team_channel_reads (
  channel_id uuid not null references public.team_channels(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (channel_id, user_id)
);

create or replace function public.can_see_team_channel(p_channel uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.team_channels c where c.id = p_channel and public.is_org_member(c.org_id)
    and (c.project_id is null or public.can_see_project(c.project_id)));
$$;

alter table public.team_channels enable row level security;
alter table public.team_messages enable row level security;
alter table public.team_channel_reads enable row level security;
create policy team_channels_read on public.team_channels for select to authenticated using (public.can_see_team_channel(id));
create policy team_messages_read on public.team_messages for select to authenticated using (public.can_see_team_channel(channel_id));
create policy team_reads_own on public.team_channel_reads for select to authenticated using (user_id = auth.uid());
-- writes only through the functions below

/** The general channel exists for every workspace (created on first use). */
create or replace function public.team_general_channel(p_org uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not public.is_org_member(p_org) then raise exception 'forbidden'; end if;
  select id into v from public.team_channels where org_id = p_org and kind = 'general';
  if v is null then
    insert into public.team_channels(org_id, kind, name, created_by) values (p_org, 'general', 'general', auth.uid())
      on conflict do nothing returning id into v;
    if v is null then select id into v from public.team_channels where org_id = p_org and kind = 'general'; end if;
  end if;
  return v;
end; $$;

/** A topic channel — managers of members or projects open them. */
create or replace function public.create_team_channel(p_org uuid, p_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not (public.has_org_permission(p_org, 'members.manage') or public.has_org_permission(p_org, 'projects.manage')) then raise exception 'forbidden'; end if;
  if char_length(trim(coalesce(p_name, ''))) not between 1 and 60 then raise exception 'invalid name'; end if;
  insert into public.team_channels(org_id, kind, name, created_by) values (p_org, 'topic', trim(p_name), auth.uid()) returning id into v;
  return v;
end; $$;

/** The project's channel (created on first use by anyone who sees the project). */
create or replace function public.project_channel(p_project uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid; p public.projects;
begin
  select * into p from public.projects where id = p_project;
  if p.id is null or not public.can_see_project(p_project) then raise exception 'forbidden'; end if;
  select id into v from public.team_channels where project_id = p_project;
  if v is null then
    insert into public.team_channels(org_id, kind, name, project_id, created_by) values (p.org_id, 'project', left(p.title, 60), p_project, auth.uid())
      on conflict (project_id) do nothing returning id into v;
    if v is null then select id into v from public.team_channels where project_id = p_project; end if;
  end if;
  return v;
end; $$;

create or replace function public.send_team_message(p_channel uuid, p_body text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not public.can_see_team_channel(p_channel) then raise exception 'forbidden'; end if;
  if exists (select 1 from public.team_channels where id = p_channel and archived_at is not null) then raise exception 'archived'; end if;
  if char_length(trim(coalesce(p_body, ''))) not between 1 and 4000 then raise exception 'invalid message'; end if;
  if (select count(*) from public.team_messages where sender_id = auth.uid() and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'too many messages';
  end if;
  insert into public.team_messages(channel_id, sender_id, body) values (p_channel, auth.uid(), trim(p_body)) returning id into v;
  update public.team_channels set last_message_at = now() where id = p_channel;
  insert into public.team_channel_reads(channel_id, user_id, last_read_at) values (p_channel, auth.uid(), now())
    on conflict (channel_id, user_id) do update set last_read_at = now();
  return v;
end; $$;

create or replace function public.mark_team_channel_read(p_channel uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_see_team_channel(p_channel) then raise exception 'forbidden'; end if;
  insert into public.team_channel_reads(channel_id, user_id, last_read_at) values (p_channel, auth.uid(), now())
    on conflict (channel_id, user_id) do update set last_read_at = now();
end; $$;

/** Channels of a workspace the caller can see, with unread counts. */
create or replace function public.team_channels_for(p_org uuid)
returns table(id uuid, kind text, name text, project_id uuid, last_message_at timestamptz, unread bigint)
language sql stable security definer set search_path = public as $$
  select c.id, c.kind, c.name, c.project_id, c.last_message_at,
         (select count(*) from public.team_messages m where m.channel_id = c.id and m.sender_id <> auth.uid()
            and m.created_at > coalesce((select r.last_read_at from public.team_channel_reads r where r.channel_id = c.id and r.user_id = auth.uid()), '-infinity'))
  from public.team_channels c
  where c.org_id = p_org and c.archived_at is null and public.can_see_team_channel(c.id)
  order by (c.kind = 'general') desc, c.last_message_at desc;
$$;

-- A file attached to a channel becomes a message in it.
create or replace function public.team_file_message()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.entity_type::text = 'team_channel' then
    insert into public.team_messages(channel_id, sender_id, file_id) values (new.entity_id, new.uploaded_by, new.id);
    update public.team_channels set last_message_at = now() where id = new.entity_id;
  end if;
  return new;
end; $$;
create trigger file_assets_team_message after insert on public.file_assets for each row execute function public.team_file_message();

-- Files: add the team channel kind to who-sees / who-attaches (M51 left it out until the table existed).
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
    else false
  end;
end; $$;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    execute 'alter publication supabase_realtime add table public.team_messages';
  end if;
exception when duplicate_object then null;
end $$;

revoke execute on function public.can_see_team_channel(uuid), public.team_general_channel(uuid), public.create_team_channel(uuid, text),
  public.project_channel(uuid), public.send_team_message(uuid, text), public.mark_team_channel_read(uuid), public.team_channels_for(uuid),
  public.team_file_message() from public, anon;
grant execute on function public.can_see_team_channel(uuid), public.team_general_channel(uuid), public.create_team_channel(uuid, text),
  public.project_channel(uuid), public.send_team_message(uuid, text), public.mark_team_channel_read(uuid), public.team_channels_for(uuid) to authenticated;
grant select on public.team_channels, public.team_messages, public.team_channel_reads to authenticated;
