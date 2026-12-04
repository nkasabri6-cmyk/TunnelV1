-- M45: Super Admin — people, TUNNEL staff and their roles, suspending a user (enforced in the database), suspending a
-- business, categories, terms versions, the audit log, and reason-logged staff access to a business's private data.

alter table public.profiles add column if not exists suspended_at timestamptz;
alter table public.profiles add column if not exists suspended_reason text check (suspended_reason is null or char_length(suspended_reason) <= 300);

-- profiles: only TUNNEL's functions may set the platform role or a suspension (the profile owner can't)
create or replace function public.profiles_admin_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('tunnel.internal', true), '') <> 'on' and auth.uid() is not null then
    new.platform_role := old.platform_role; new.suspended_at := old.suspended_at; new.suspended_reason := old.suspended_reason;
  end if;
  return new;
end; $$;
-- runs after the older guard (which rejects role changes outright), so that guard keeps its error
drop trigger if exists zz_profiles_admin_guard on public.profiles;
create trigger zz_profiles_admin_guard before update on public.profiles for each row execute function public.profiles_admin_guard();

-- a suspended person loses every workspace permission and staff role, everywhere RLS asks
create or replace function public.is_suspended()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and suspended_at is not null);
$$;

create or replace function public.has_org_permission(p_org uuid, p_perm text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.memberships m
    join public.org_roles r on r.id = m.role_id
    join public.organizations o on o.id = m.org_id
    join public.profiles pr on pr.id = m.user_id
    where m.org_id = p_org
      and m.user_id = auth.uid()
      and o.status = 'active'
      and pr.suspended_at is null
      and (r.key = 'owner' or p_perm = any(r.permissions) or '*' = any(r.permissions))
  );
$$;

create or replace function public.is_org_member(p_org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.memberships m join public.profiles pr on pr.id = m.user_id
                 where m.org_id = p_org and m.user_id = auth.uid() and pr.suspended_at is null);
$$;

create or replace function public.is_platform_staff(roles public.platform_role[] default null)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.platform_role <> 'none'
      and p.suspended_at is null
      and (roles is null or p.platform_role = any(roles) or p.platform_role = 'super_admin')
  );
$$;

-- ---------------------------------------------------------------------------
-- People and staff
-- ---------------------------------------------------------------------------
create or replace function public.admin_users(p_q text default null, p_staff_only boolean default false, p_limit int default 100)
returns table(id uuid, email text, full_name text, platform_role public.platform_role, created_at timestamptz, suspended_at timestamptz,
              suspended_reason text, workspaces bigint, orders bigint)
language sql stable security definer set search_path = public as $$
  select p.id, p.email::text, p.full_name, p.platform_role, p.created_at, p.suspended_at, p.suspended_reason,
         (select count(*) from public.memberships m where m.user_id = p.id),
         (select count(*) from public.orders o where o.buyer_user_id = p.id)
  from public.profiles p
  where public.is_platform_staff(array['admin', 'support']::public.platform_role[])
    and (not p_staff_only or p.platform_role <> 'none')
    and (coalesce(trim(p_q), '') = '' or p.email::text ilike '%' || trim(p_q) || '%' or p.full_name ilike '%' || trim(p_q) || '%')
  order by p.created_at desc
  limit least(greatest(coalesce(p_limit, 100), 1), 500);
$$;

/** Super admins only: set a person's TUNNEL staff role. Nobody changes their own role; the last super admin stays. */
create or replace function public.admin_set_platform_role(p_user uuid, p_role public.platform_role)
returns void language plpgsql security definer set search_path = public as $$
declare v_old public.platform_role;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and platform_role = 'super_admin' and suspended_at is null) then raise exception 'forbidden'; end if;
  if p_user = auth.uid() then raise exception 'not your own role'; end if;
  select platform_role into v_old from public.profiles where id = p_user;
  if v_old is null then raise exception 'not found'; end if;
  if v_old = 'super_admin' and p_role <> 'super_admin' and (select count(*) from public.profiles where platform_role = 'super_admin') <= 1 then raise exception 'last super admin'; end if;
  perform set_config('tunnel.internal', 'on', true);
  update public.profiles set platform_role = p_role where id = p_user;
  perform set_config('tunnel.internal', 'off', true);
  perform public.log_audit(null, 'staff.role', 'profile', p_user::text, jsonb_build_object('from', v_old, 'to', p_role));
end; $$;

/** Admins: suspend or restore a person (with a reason). Staff can't be suspended except by a super admin. */
create or replace function public.admin_suspend_user(p_user uuid, p_suspend boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_role public.platform_role;
begin
  if not public.is_platform_staff(array['admin']::public.platform_role[]) then raise exception 'forbidden'; end if;
  if p_user = auth.uid() then raise exception 'not yourself'; end if;
  select platform_role into v_role from public.profiles where id = p_user;
  if v_role is null then raise exception 'not found'; end if;
  if v_role <> 'none' and not exists (select 1 from public.profiles where id = auth.uid() and platform_role = 'super_admin') then raise exception 'forbidden'; end if;
  if p_suspend and char_length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'reason required'; end if;
  perform set_config('tunnel.internal', 'on', true);
  update public.profiles set suspended_at = case when p_suspend then now() end, suspended_reason = case when p_suspend then left(trim(p_reason), 300) end where id = p_user;
  perform set_config('tunnel.internal', 'off', true);
  perform public.log_audit(null, case when p_suspend then 'user.suspend' else 'user.restore' end, 'profile', p_user::text, jsonb_build_object('reason', p_reason));
end; $$;

-- ---------------------------------------------------------------------------
-- Businesses
-- ---------------------------------------------------------------------------
create or replace function public.admin_orgs(p_q text default null, p_limit int default 100)
returns table(id uuid, slug text, name text, business_types public.business_type[], status public.org_status, vendor_status public.vendor_status,
              created_at timestamptz, members bigint, sales bigint, purchases bigint)
language sql stable security definer set search_path = public as $$
  select o.id, o.slug::text, o.name, o.business_types, o.status, o.vendor_status, o.created_at,
         (select count(*) from public.memberships m where m.org_id = o.id),
         (select count(*) from public.orders x where x.vendor_org_id = o.id),
         (select count(*) from public.orders x where x.buyer_org_id = o.id)
  from public.organizations o
  where public.is_platform_staff(array['admin', 'support', 'finance']::public.platform_role[])
    and (coalesce(trim(p_q), '') = '' or o.name ilike '%' || trim(p_q) || '%' or o.slug::text ilike '%' || trim(p_q) || '%')
  order by o.created_at desc
  limit least(greatest(coalesce(p_limit, 100), 1), 500);
$$;

/** Admins: suspend or restore a whole business — its members lose every permission in it while suspended. */
create or replace function public.admin_set_org_status(p_org uuid, p_status public.org_status, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_staff(array['admin']::public.platform_role[]) then raise exception 'forbidden'; end if;
  if p_status = 'suspended' and char_length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'reason required'; end if;
  update public.organizations set status = p_status where id = p_org;
  if not found then raise exception 'not found'; end if;
  perform public.log_audit(p_org, case when p_status = 'suspended' then 'org.suspend' else 'org.restore' end, 'organization', p_org::text, jsonb_build_object('reason', p_reason));
end; $$;

-- ---------------------------------------------------------------------------
-- Staff access to a business's private data: a reason is required and logged
-- ---------------------------------------------------------------------------
create or replace function public.staff_log_access(p_entity text, p_id text, p_org uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_staff(array['admin', 'support', 'finance']::public.platform_role[]) then raise exception 'forbidden'; end if;
  if p_entity not in ('order', 'organization', 'ticket', 'dispute') then raise exception 'invalid entity'; end if;
  if char_length(trim(coalesce(p_reason, ''))) < 5 then raise exception 'reason required'; end if;
  perform public.log_audit(p_org, 'staff.access', p_entity, p_id, jsonb_build_object('reason', left(trim(p_reason), 300)));
end; $$;

create or replace function public.staff_recent_access(p_entity text, p_id text)
returns timestamptz language sql stable security definer set search_path = public as $$
  select max(created_at) from public.audit_logs
  where actor_id = auth.uid() and action = 'staff.access' and entity = p_entity and entity_id = p_id and created_at > now() - interval '1 hour';
$$;

create or replace function public.admin_audit(p_action text default null, p_org uuid default null, p_limit int default 200)
returns table(id bigint, created_at timestamptz, action text, entity text, entity_id text, data jsonb, actor_email text, actor_name text, org_name text)
language sql stable security definer set search_path = public as $$
  select a.id, a.created_at, a.action, a.entity, a.entity_id, a.data, p.email::text, p.full_name, o.name
  from public.audit_logs a left join public.profiles p on p.id = a.actor_id left join public.organizations o on o.id = a.org_id
  where public.is_platform_staff(array['admin']::public.platform_role[])
    and (p_action is null or a.action like p_action || '%') and (p_org is null or a.org_id = p_org)
  order by a.id desc
  limit least(greatest(coalesce(p_limit, 200), 1), 1000);
$$;


/** Members of a business — only right after the staff member logged a reason for opening it. */
create or replace function public.admin_org_members(p_org uuid)
returns table(full_name text, email text, role_key text, joined timestamptz, suspended boolean)
language sql stable security definer set search_path = public as $$
  select p.full_name, p.email::text, r.key, m.created_at, p.suspended_at is not null
  from public.memberships m join public.profiles p on p.id = m.user_id join public.org_roles r on r.id = m.role_id
  where m.org_id = p_org and public.is_platform_staff(array['admin', 'support', 'finance']::public.platform_role[])
    and public.staff_recent_access('organization', p_org::text) is not null
  order by m.created_at;
$$;

-- ---------------------------------------------------------------------------
-- Categories and terms
-- ---------------------------------------------------------------------------
create or replace function public.admin_save_category(p_id uuid, p_parent uuid, p_slug text, p_he text, p_ar text, p_en text, p_sort int, p_active boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.is_platform_staff(array['admin']::public.platform_role[]) then raise exception 'forbidden'; end if;
  if char_length(trim(coalesce(p_he, ''))) < 2 or char_length(trim(coalesce(p_ar, ''))) < 2 or char_length(trim(coalesce(p_en, ''))) < 2 then raise exception 'names required'; end if;
  if p_id is null then
    if p_parent is not null and not exists (select 1 from public.categories where id = p_parent) then raise exception 'unknown parent'; end if;
    insert into public.categories(parent_id, slug, name_he, name_ar, name_en, sort, is_active)
    values (p_parent, lower(trim(p_slug)), trim(p_he), trim(p_ar), trim(p_en), coalesce(p_sort, 100), coalesce(p_active, true)) returning id into v_id;
  else
    update public.categories set name_he = trim(p_he), name_ar = trim(p_ar), name_en = trim(p_en), sort = coalesce(p_sort, sort), is_active = coalesce(p_active, is_active)
    where id = p_id returning id into v_id;
    if v_id is null then raise exception 'not found'; end if;
  end if;
  perform public.log_audit(null, 'category.save', 'category', v_id::text, jsonb_build_object('slug', p_slug, 'active', p_active));
  return v_id;
end; $$;

/** Publish a new version of a legal document; it becomes the current one (acceptances are per version). */
create or replace function public.admin_publish_terms(p_doc text, p_version text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.is_platform_staff(array['admin']::public.platform_role[]) then raise exception 'forbidden'; end if;
  if coalesce(trim(p_version), '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}(\.[0-9]+)?$' then raise exception 'version must be a date'; end if;
  update public.terms_versions set is_current = false where doc_key = p_doc and is_current;
  insert into public.terms_versions(doc_key, version, is_current) values (p_doc, trim(p_version), true) returning id into v_id;
  perform public.log_audit(null, 'terms.publish', 'terms', p_doc, jsonb_build_object('version', p_version));
  return v_id;
end; $$;

revoke execute on function public.profiles_admin_guard() from public, anon, authenticated;
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('admin_users','admin_set_platform_role','admin_suspend_user','admin_orgs','admin_set_org_status',
      'staff_log_access','staff_recent_access','admin_org_members','admin_audit','admin_save_category','admin_publish_terms','is_suspended')
  loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
