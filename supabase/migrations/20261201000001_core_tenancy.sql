-- TUNNEL core: identity, multi-tenant organizations, roles & permissions, audit.
-- Every tenant-owned table carries org_id and is protected by RLS.

create extension if not exists pgcrypto;
create extension if not exists citext;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.platform_role as enum ('none', 'super_admin', 'admin', 'support', 'finance', 'moderator');
create type public.org_status as enum ('active', 'suspended');
create type public.vendor_status as enum ('none', 'pending', 'needs_info', 'approved', 'rejected', 'suspended');
create type public.app_locale as enum ('he', 'ar', 'en');

-- Business types drive which modules a workspace sees (section 13 of the brief).
create type public.business_type as enum (
  'customer',            -- regular buyer / brand owner
  'ad_agency',
  'print_house',
  'graphic_designer',
  'social_manager',
  'photographer',
  'production_company',
  'influencer',
  'signage',
  'events',
  'digital_marketing',
  'web_studio',
  'promo_products',
  'copywriting',
  'other'
);

-- ---------------------------------------------------------------------------
-- Profiles (1:1 with auth.users)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email citext not null,
  full_name text,
  avatar_url text,
  phone text,
  locale public.app_locale not null default 'he',
  platform_role public.platform_role not null default 'none',
  last_org_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Emails that become platform super admins on sign-up (bootstrap only).
create table public.platform_admin_bootstrap (
  email citext primary key,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Organizations (tenants)
-- ---------------------------------------------------------------------------
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  slug citext not null unique check (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$'),
  name text not null check (char_length(name) between 2 and 120),
  business_types public.business_type[] not null default '{customer}',
  status public.org_status not null default 'active',
  vendor_status public.vendor_status not null default 'none',
  logo_url text,
  default_locale public.app_locale not null default 'he',
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Permission catalog. Keys are referenced by roles and enforced in SQL.
create table public.permissions (
  key text primary key,
  module text not null,
  description text not null
);

-- Roles are per organization. System roles are created for every org and can't be deleted.
create table public.org_roles (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  key text not null check (key ~ '^[a-z0-9_]{2,40}$'),
  name text not null,
  permissions text[] not null default '{}',
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  unique (org_id, key)
);

create table public.memberships (
  org_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role_id uuid not null references public.org_roles(id),
  is_external boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index memberships_user_idx on public.memberships(user_id);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  email citext not null,
  role_id uuid not null references public.org_roles(id) on delete cascade,
  token text not null unique default encode(gen_random_bytes(24), 'hex'),
  invited_by uuid not null references public.profiles(id),
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index invitations_open_unique on public.invitations(org_id, email)
  where accepted_at is null and revoked_at is null;

-- ---------------------------------------------------------------------------
-- Audit log (append-only; written by security definer functions)
-- ---------------------------------------------------------------------------
create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles(id),
  org_id uuid references public.organizations(id) on delete set null,
  action text not null,
  entity text not null,
  entity_id text,
  data jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index audit_logs_org_idx on public.audit_logs(org_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Helper functions (security definer, fixed search_path)
-- ---------------------------------------------------------------------------
create or replace function public.is_platform_staff(roles public.platform_role[] default null)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.platform_role <> 'none'
      and (roles is null or p.platform_role = any(roles) or p.platform_role = 'super_admin')
  );
$$;

create or replace function public.is_org_member(p_org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.memberships m where m.org_id = p_org and m.user_id = auth.uid());
$$;

create or replace function public.has_org_permission(p_org uuid, p_perm text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.memberships m
    join public.org_roles r on r.id = m.role_id
    join public.organizations o on o.id = m.org_id
    where m.org_id = p_org
      and m.user_id = auth.uid()
      and o.status = 'active'
      and (r.key = 'owner' or p_perm = any(r.permissions) or '*' = any(r.permissions))
  );
$$;

create or replace function public.log_audit(p_org uuid, p_action text, p_entity text, p_entity_id text, p_data jsonb default '{}')
returns void language sql security definer set search_path = public as $$
  insert into public.audit_logs(actor_id, org_id, action, entity, entity_id, data)
  values (auth.uid(), p_org, p_action, p_entity, p_entity_id, coalesce(p_data, '{}'));
$$;
revoke execute on function public.log_audit(uuid, text, text, text, jsonb) from public, anon, authenticated;

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end; $$;

create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();
create trigger organizations_touch before update on public.organizations for each row execute function public.touch_updated_at();

-- New auth user -> profile
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_locale public.app_locale;
begin
  v_locale := case when new.raw_user_meta_data->>'locale' in ('he','ar','en')
                   then (new.raw_user_meta_data->>'locale')::public.app_locale else 'he' end;
  insert into public.profiles(id, email, full_name, locale, platform_role)
  values (
    new.id, new.email,
    nullif(new.raw_user_meta_data->>'full_name', ''),
    v_locale,
    case when exists (select 1 from public.platform_admin_bootstrap b where b.email = new.email)
         then 'super_admin'::public.platform_role else 'none' end
  );
  return new;
end; $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Users may edit their own profile but never their platform_role.
create or replace function public.guard_profile_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- auth.uid() is null only for trusted server-side SQL (migrations / service role); anon has no update policy.
  if new.platform_role is distinct from old.platform_role
     and auth.uid() is not null
     and not public.is_platform_staff(array['super_admin']::public.platform_role[]) then
    raise exception 'not allowed to change platform_role';
  end if;
  if new.email is distinct from old.email and auth.uid() is not null then
    new.email := old.email; -- email is owned by auth.users
  end if;
  return new;
end; $$;
create trigger profiles_guard before update on public.profiles for each row execute function public.guard_profile_update();

-- ---------------------------------------------------------------------------
-- Permission catalog + system role templates
-- ---------------------------------------------------------------------------
insert into public.permissions(key, module, description) values
  ('org.manage',          'settings',  'Edit workspace settings and business types'),
  ('members.view',        'team',      'View team members'),
  ('members.manage',      'team',      'Invite, remove and change roles of members'),
  ('roles.manage',        'team',      'Create and edit custom roles'),
  ('clients.view',        'crm',       'View clients and leads'),
  ('clients.manage',      'crm',       'Create and edit clients and leads'),
  ('projects.view',       'projects',  'View projects assigned or shared with the user'),
  ('projects.view_all',   'projects',  'View every project in the workspace'),
  ('projects.manage',     'projects',  'Create and edit projects and tasks'),
  ('orders.view',         'orders',    'View orders'),
  ('orders.manage',       'orders',    'Create, quote and update orders'),
  ('catalog.manage',      'catalog',   'Manage products, services and pricing'),
  ('finance.view',        'finance',   'View revenue, expenses and profitability'),
  ('finance.manage',      'finance',   'Manage payments, payouts and financial records'),
  ('social.view',         'social',    'View social calendars and analytics'),
  ('social.publish',      'social',    'Create and schedule social posts'),
  ('marketing.manage',    'marketing', 'Manage campaigns, leads forms and automations'),
  ('brand.manage',        'brand',     'Manage brand center assets'),
  ('support.manage',      'support',   'Handle customer service tickets'),
  ('vendor.manage',       'vendor',    'Manage the vendor application and public page'),
  ('integrations.manage', 'integrations', 'Connect and disconnect integrations'),
  ('audit.view',          'settings',  'View the workspace audit log');

create table public.role_templates (
  key text primary key,
  name_he text not null,
  name_ar text not null,
  name_en text not null,
  permissions text[] not null,
  sort int not null
);

insert into public.role_templates(key, name_he, name_ar, name_en, permissions, sort) values
  ('owner', 'בעלים', 'المالك', 'Owner', '{*}', 1),
  ('manager', 'מנהל', 'مدير', 'Manager',
     '{org.manage,members.view,members.manage,clients.view,clients.manage,projects.view,projects.view_all,projects.manage,orders.view,orders.manage,catalog.manage,social.view,social.publish,marketing.manage,brand.manage,support.manage,vendor.manage,integrations.manage,audit.view}', 2),
  ('sales', 'מכירות', 'مبيعات', 'Sales', '{clients.view,clients.manage,orders.view,orders.manage,projects.view}', 3),
  ('finance', 'כספים', 'مالية', 'Finance', '{finance.view,finance.manage,orders.view,clients.view}', 4),
  ('designer', 'מעצב', 'مصمم', 'Designer', '{projects.view,brand.manage}', 5),
  ('project_manager', 'מנהל פרויקטים', 'مدير مشاريع', 'Project manager', '{projects.view,projects.view_all,projects.manage,clients.view,orders.view,members.view}', 6),
  ('social_manager', 'מנהל סושיאל', 'مدير سوشيال', 'Social manager', '{social.view,social.publish,brand.manage,projects.view}', 7),
  ('production', 'עובד ייצור', 'عامل إنتاج', 'Production', '{orders.view,projects.view}', 8),
  ('support', 'שירות לקוחות', 'خدمة العملاء', 'Customer service', '{support.manage,orders.view,clients.view}', 9),
  ('external', 'עובד חיצוני', 'متعاون خارجي', 'External collaborator', '{projects.view}', 10);

-- ---------------------------------------------------------------------------
-- Tenant RPCs
-- ---------------------------------------------------------------------------
create or replace function public.create_organization(p_name text, p_slug text, p_business_types public.business_type[])
returns public.organizations language plpgsql security definer set search_path = public as $$
declare v_org public.organizations; v_owner uuid;
begin
  if auth.uid() is null then raise exception 'auth required'; end if;
  if (select count(*) from public.memberships where user_id = auth.uid()) >= 20 then
    raise exception 'workspace limit reached';
  end if;
  insert into public.organizations(name, slug, business_types, created_by)
  values (trim(p_name), lower(trim(p_slug)),
          coalesce(nullif(p_business_types, '{}'), '{customer}'), auth.uid())
  returning * into v_org;

  insert into public.org_roles(org_id, key, name, permissions, is_system)
  select v_org.id, t.key, t.name_he, t.permissions, true from public.role_templates t;

  select id into v_owner from public.org_roles where org_id = v_org.id and key = 'owner';
  insert into public.memberships(org_id, user_id, role_id) values (v_org.id, auth.uid(), v_owner);
  update public.profiles set last_org_id = v_org.id where id = auth.uid();
  perform public.log_audit(v_org.id, 'org.create', 'organization', v_org.id::text, jsonb_build_object('name', v_org.name));
  return v_org;
end; $$;

create or replace function public.invite_member(p_org uuid, p_email text, p_role uuid)
returns public.invitations language plpgsql security definer set search_path = public as $$
declare v_inv public.invitations; v_role_key text;
begin
  if not public.has_org_permission(p_org, 'members.manage') then raise exception 'forbidden'; end if;
  select key into v_role_key from public.org_roles where id = p_role and org_id = p_org;
  if v_role_key is null then raise exception 'role not in workspace'; end if;
  if v_role_key = 'owner' and not public.has_org_permission(p_org, '*') then raise exception 'only owners can invite owners'; end if;
  if exists (select 1 from public.memberships m join public.profiles p on p.id = m.user_id
             where m.org_id = p_org and p.email = lower(trim(p_email))) then
    raise exception 'already a member';
  end if;
  update public.invitations set revoked_at = now()
   where org_id = p_org and email = lower(trim(p_email)) and accepted_at is null and revoked_at is null;
  insert into public.invitations(org_id, email, role_id, invited_by)
  values (p_org, lower(trim(p_email)), p_role, auth.uid()) returning * into v_inv;
  perform public.log_audit(p_org, 'member.invite', 'invitation', v_inv.id::text, jsonb_build_object('email', v_inv.email, 'role', v_role_key));
  return v_inv;
end; $$;

create or replace function public.accept_invitation(p_token text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_inv public.invitations; v_email citext;
begin
  if auth.uid() is null then raise exception 'auth required'; end if;
  select email into v_email from public.profiles where id = auth.uid();
  select * into v_inv from public.invitations where token = p_token for update;
  if v_inv.id is null or v_inv.revoked_at is not null or v_inv.accepted_at is not null or v_inv.expires_at < now() then
    raise exception 'invitation invalid or expired';
  end if;
  if v_inv.email <> v_email then raise exception 'invitation is for a different email'; end if;
  insert into public.memberships(org_id, user_id, role_id, is_external)
  values (v_inv.org_id, auth.uid(), v_inv.role_id,
          (select key = 'external' from public.org_roles where id = v_inv.role_id))
  on conflict (org_id, user_id) do nothing;
  update public.invitations set accepted_at = now() where id = v_inv.id;
  update public.profiles set last_org_id = v_inv.org_id where id = auth.uid();
  perform public.log_audit(v_inv.org_id, 'member.join', 'membership', auth.uid()::text, '{}');
  return v_inv.org_id;
end; $$;

-- Invitation preview for the accept page (only exposes org name + role, needs the secret token).
create or replace function public.invitation_preview(p_token text)
returns table(org_name text, role_name text, email citext, expired boolean)
language sql stable security definer set search_path = public as $$
  select o.name, r.name, i.email,
         (i.expires_at < now() or i.revoked_at is not null or i.accepted_at is not null)
  from public.invitations i
  join public.organizations o on o.id = i.org_id
  join public.org_roles r on r.id = i.role_id
  where i.token = p_token;
$$;

create or replace function public.change_member_role(p_org uuid, p_user uuid, p_role uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_new_key text; v_old_key text; v_owners int;
begin
  if not public.has_org_permission(p_org, 'members.manage') then raise exception 'forbidden'; end if;
  select key into v_new_key from public.org_roles where id = p_role and org_id = p_org;
  if v_new_key is null then raise exception 'role not in workspace'; end if;
  select r.key into v_old_key from public.memberships m join public.org_roles r on r.id = m.role_id
   where m.org_id = p_org and m.user_id = p_user;
  if v_old_key is null then raise exception 'not a member'; end if;
  if (v_new_key = 'owner' or v_old_key = 'owner') and not public.has_org_permission(p_org, '*') then
    raise exception 'only owners can change owner roles';
  end if;
  if v_old_key = 'owner' and v_new_key <> 'owner' then
    select count(*) into v_owners from public.memberships m join public.org_roles r on r.id = m.role_id
     where m.org_id = p_org and r.key = 'owner';
    if v_owners <= 1 then raise exception 'workspace needs at least one owner'; end if;
  end if;
  update public.memberships set role_id = p_role where org_id = p_org and user_id = p_user;
  perform public.log_audit(p_org, 'member.role_change', 'membership', p_user::text,
    jsonb_build_object('from', v_old_key, 'to', v_new_key));
end; $$;

create or replace function public.remove_member(p_org uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_key text; v_owners int;
begin
  if p_user <> auth.uid() and not public.has_org_permission(p_org, 'members.manage') then raise exception 'forbidden'; end if;
  select r.key into v_key from public.memberships m join public.org_roles r on r.id = m.role_id
   where m.org_id = p_org and m.user_id = p_user;
  if v_key is null then raise exception 'not a member'; end if;
  if v_key = 'owner' then
    if p_user <> auth.uid() and not public.has_org_permission(p_org, '*') then raise exception 'only owners can remove owners'; end if;
    select count(*) into v_owners from public.memberships m join public.org_roles r on r.id = m.role_id
     where m.org_id = p_org and r.key = 'owner';
    if v_owners <= 1 then raise exception 'workspace needs at least one owner'; end if;
  end if;
  delete from public.memberships where org_id = p_org and user_id = p_user;
  perform public.log_audit(p_org, 'member.remove', 'membership', p_user::text, '{}');
end; $$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.platform_admin_bootstrap enable row level security;
alter table public.organizations enable row level security;
alter table public.permissions enable row level security;
alter table public.role_templates enable row level security;
alter table public.org_roles enable row level security;
alter table public.memberships enable row level security;
alter table public.invitations enable row level security;
alter table public.audit_logs enable row level security;

-- profiles: self, co-members (name/avatar via app), platform staff
create policy profiles_select on public.profiles for select to authenticated using (
  id = auth.uid()
  or public.is_platform_staff()
  or exists (select 1 from public.memberships a join public.memberships b on a.org_id = b.org_id
             where a.user_id = auth.uid() and b.user_id = profiles.id)
);
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_platform_staff(array['super_admin']::public.platform_role[]))
  with check (id = auth.uid() or public.is_platform_staff(array['super_admin']::public.platform_role[]));

-- bootstrap list: super admins only
create policy bootstrap_admin on public.platform_admin_bootstrap for all to authenticated
  using (public.is_platform_staff(array['super_admin']::public.platform_role[]))
  with check (public.is_platform_staff(array['super_admin']::public.platform_role[]));

-- organizations: members read; org.manage updates (status/vendor_status guarded by trigger); staff read all
create policy org_select on public.organizations for select to authenticated
  using (public.is_org_member(id) or public.is_platform_staff());
create policy org_update on public.organizations for update to authenticated
  using (public.has_org_permission(id, 'org.manage') or public.is_platform_staff(array['admin']::public.platform_role[]))
  with check (public.has_org_permission(id, 'org.manage') or public.is_platform_staff(array['admin']::public.platform_role[]));

create or replace function public.guard_org_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (new.status is distinct from old.status or new.vendor_status is distinct from old.vendor_status
      or new.created_by is distinct from old.created_by)
     and not public.is_platform_staff(array['admin']::public.platform_role[])
     and current_setting('tunnel.internal', true) is distinct from 'on' then
    raise exception 'status fields are managed by TUNNEL';
  end if;
  return new;
end; $$;
create trigger organizations_guard before update on public.organizations for each row execute function public.guard_org_update();

create policy permissions_read on public.permissions for select to authenticated using (true);
create policy role_templates_read on public.role_templates for select to authenticated using (true);

create policy org_roles_select on public.org_roles for select to authenticated
  using (public.is_org_member(org_id) or public.is_platform_staff());
create policy org_roles_insert on public.org_roles for insert to authenticated
  with check (public.has_org_permission(org_id, 'roles.manage') and not is_system and not ('*' = any(permissions)));
create policy org_roles_update on public.org_roles for update to authenticated
  using (public.has_org_permission(org_id, 'roles.manage') and not is_system)
  with check (public.has_org_permission(org_id, 'roles.manage') and not is_system and not ('*' = any(permissions)));
create policy org_roles_delete on public.org_roles for delete to authenticated
  using (public.has_org_permission(org_id, 'roles.manage') and not is_system);

create policy memberships_select on public.memberships for select to authenticated
  using (public.is_org_member(org_id) or public.is_platform_staff());
-- writes go through RPCs only (no insert/update/delete policies)

create policy invitations_select on public.invitations for select to authenticated
  using (public.has_org_permission(org_id, 'members.manage'));
create policy invitations_revoke on public.invitations for update to authenticated
  using (public.has_org_permission(org_id, 'members.manage'))
  with check (public.has_org_permission(org_id, 'members.manage'));

create policy audit_select on public.audit_logs for select to authenticated
  using ((org_id is not null and public.has_org_permission(org_id, 'audit.view'))
         or public.is_platform_staff(array['admin']::public.platform_role[]));

grant execute on function public.create_organization(text, text, public.business_type[]) to authenticated;
grant execute on function public.invite_member(uuid, text, uuid) to authenticated;
grant execute on function public.accept_invitation(text) to authenticated;
grant execute on function public.invitation_preview(text) to authenticated, anon;
grant execute on function public.change_member_role(uuid, uuid, uuid) to authenticated;
grant execute on function public.remove_member(uuid, uuid) to authenticated;
