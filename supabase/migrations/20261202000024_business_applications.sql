-- M24: Businesses join TUNNEL by application only (Addendum 5 §4–§6, §13).
-- A business applies without an account. TUNNEL staff review it (statuses, notes, history, assignee).
-- Approval issues a one-time invite link; only the applicant's email can redeem it.
-- Redeeming creates the account's workspace, but the public store still needs its own review
-- (quality control: account approval ≠ management access ≠ store publishing).

create type public.application_status as enum
  ('new', 'in_review', 'needs_info', 'approved', 'invited', 'joined', 'rejected', 'cancelled', 'suspended');

create table public.business_applications (
  id uuid primary key default gen_random_uuid(),
  business_name text not null check (char_length(business_name) between 2 and 120),
  contact_name text not null check (char_length(contact_name) between 2 and 120),
  email citext not null check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone text not null check (phone ~ '^\+?[0-9 ()-]{9,20}$'),
  business_types public.business_type[] not null check (cardinality(business_types) between 1 and 5 and not ('customer' = any(business_types))),
  category_ids uuid[] not null default '{}' check (cardinality(category_ids) <= 20),
  area text check (area is null or char_length(area) <= 80),
  website text check (website is null or char_length(website) <= 300),
  about text check (about is null or char_length(about) <= 2000),
  legal_entity public.legal_entity,
  tax_id text check (tax_id is null or tax_id ~ '^[0-9]{8,9}$'),
  locale public.app_locale not null default 'he',
  status public.application_status not null default 'new',
  assignee_id uuid references public.profiles(id),
  invite_hash text,
  invite_expires_at timestamptz,
  invites_sent int not null default 0,
  org_id uuid references public.organizations(id) on delete set null,
  joined_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- one live application per email
create unique index business_app_one_live on public.business_applications(email)
  where status in ('new', 'in_review', 'needs_info', 'approved', 'invited');
create index business_app_status on public.business_applications(status, created_at desc);
create trigger business_app_touch before update on public.business_applications
  for each row execute function public.touch_updated_at();

create table public.business_application_events (
  id bigint generated always as identity primary key,
  application_id uuid not null references public.business_applications(id) on delete cascade,
  actor_id uuid references public.profiles(id),
  kind text not null check (kind in ('submitted', 'status', 'note', 'assign', 'invite', 'invite_cancelled', 'joined')),
  body text check (body is null or char_length(body) <= 2000),
  data jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index business_app_events_app on public.business_application_events(application_id, created_at);

-- approval settings (single row)
create table public.onboarding_settings (
  id boolean primary key default true check (id),
  invite_ttl_days int not null default 7 check (invite_ttl_days between 1 and 30),
  require_tax_id boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.onboarding_settings default values;

alter table public.business_applications enable row level security;
alter table public.business_application_events enable row level security;
alter table public.onboarding_settings enable row level security;

-- staff only; applicants never read the table directly (they get answers through functions)
create policy business_app_staff_read on public.business_applications for select to authenticated
  using (public.is_platform_staff(array['admin','support']::public.platform_role[]));
create policy business_app_events_staff_read on public.business_application_events for select to authenticated
  using (public.is_platform_staff(array['admin','support']::public.platform_role[]));
create policy onboarding_settings_staff_read on public.onboarding_settings for select to authenticated
  using (public.is_platform_staff(array['admin','support']::public.platform_role[]));

-- ---------------------------------------------------------------------------
-- Apply (anonymous allowed)
-- ---------------------------------------------------------------------------
create or replace function public.submit_business_application(
  p_business_name text, p_contact_name text, p_email text, p_phone text,
  p_business_types public.business_type[], p_category_ids uuid[], p_area text, p_website text, p_about text,
  p_legal_entity public.legal_entity, p_tax_id text, p_locale public.app_locale)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_req boolean;
begin
  select require_tax_id into v_req from public.onboarding_settings;
  if coalesce(v_req, true) and (p_tax_id is null or p_legal_entity is null) then raise exception 'tax id required'; end if;
  if exists (select 1 from public.business_applications where email = lower(trim(p_email))
             and status in ('new', 'in_review', 'needs_info', 'approved', 'invited')) then
    raise exception 'application already open' using errcode = 'P0001';
  end if;
  -- simple flood guard
  if (select count(*) from public.business_applications where created_at > now() - interval '1 hour') > 200 then
    raise exception 'try later';
  end if;
  insert into public.business_applications(business_name, contact_name, email, phone, business_types, category_ids,
    area, website, about, legal_entity, tax_id, locale)
  values (trim(p_business_name), trim(p_contact_name), lower(trim(p_email)), trim(p_phone), p_business_types,
    coalesce(p_category_ids, '{}'), nullif(trim(p_area), ''), nullif(trim(p_website), ''), nullif(trim(p_about), ''),
    p_legal_entity, nullif(trim(p_tax_id), ''), coalesce(p_locale, 'he'))
  returning id into v_id;
  insert into public.business_application_events(application_id, actor_id, kind) values (v_id, auth.uid(), 'submitted');
  return v_id;
end; $$;

-- ---------------------------------------------------------------------------
-- Review (staff)
-- ---------------------------------------------------------------------------
create or replace function public.review_business_application(p_app uuid, p_status public.application_status, p_note text)
returns public.business_applications language plpgsql security definer set search_path = public as $$
declare v public.business_applications;
begin
  if not public.is_platform_staff(array['admin','support']::public.platform_role[]) then raise exception 'forbidden'; end if;
  if p_status not in ('in_review', 'needs_info', 'approved', 'rejected', 'suspended') then raise exception 'invalid status'; end if;
  if p_status in ('rejected', 'needs_info', 'suspended') and coalesce(trim(p_note), '') = '' then
    raise exception 'a note is required for this decision';
  end if;
  select * into v from public.business_applications where id = p_app for update;
  if v.id is null then raise exception 'application not found'; end if;
  if v.status in ('joined') and p_status <> 'suspended' then raise exception 'already joined'; end if;
  update public.business_applications
     set status = p_status,
         invite_hash = case when p_status in ('rejected', 'suspended', 'needs_info', 'in_review') then null else invite_hash end,
         invite_expires_at = case when p_status in ('rejected', 'suspended', 'needs_info', 'in_review') then null else invite_expires_at end
   where id = p_app returning * into v;
  -- suspending a business that already joined also takes its store offline
  if p_status = 'suspended' and v.org_id is not null then
    perform set_config('tunnel.internal', 'on', true);
    update public.organizations set vendor_status = 'suspended' where id = v.org_id;
    perform set_config('tunnel.internal', '', true);
  end if;
  insert into public.business_application_events(application_id, actor_id, kind, body, data)
  values (p_app, auth.uid(), 'status', nullif(trim(p_note), ''), jsonb_build_object('status', p_status));
  perform public.log_audit(v.org_id, 'application.review', 'business_application', p_app::text, jsonb_build_object('status', p_status));
  return v;
end; $$;

create or replace function public.note_business_application(p_app uuid, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_staff(array['admin','support']::public.platform_role[]) then raise exception 'forbidden'; end if;
  if coalesce(trim(p_note), '') = '' then raise exception 'empty note'; end if;
  if not exists (select 1 from public.business_applications where id = p_app) then raise exception 'application not found'; end if;
  insert into public.business_application_events(application_id, actor_id, kind, body) values (p_app, auth.uid(), 'note', trim(p_note));
end; $$;

create or replace function public.assign_business_application(p_app uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_staff(array['admin','support']::public.platform_role[]) then raise exception 'forbidden'; end if;
  if p_user is not null and not exists (select 1 from public.profiles where id = p_user and platform_role in ('super_admin','admin','support')) then
    raise exception 'assignee must be TUNNEL staff';
  end if;
  update public.business_applications set assignee_id = p_user,
         status = case when status = 'new' then 'in_review' else status end
   where id = p_app;
  if not found then raise exception 'application not found'; end if;
  insert into public.business_application_events(application_id, actor_id, kind, data)
  values (p_app, auth.uid(), 'assign', jsonb_build_object('assignee', p_user));
end; $$;

/** Issue (or re-issue) the one-time invite. Returns the raw token once; only its hash is stored. */
create or replace function public.issue_business_invite(p_app uuid)
returns text language plpgsql security definer set search_path = public as $$
declare v public.business_applications; v_token text; v_ttl int;
begin
  if not public.is_platform_staff(array['admin','support']::public.platform_role[]) then raise exception 'forbidden'; end if;
  select * into v from public.business_applications where id = p_app for update;
  if v.id is null then raise exception 'application not found'; end if;
  if v.status not in ('approved', 'invited') then raise exception 'approve the application first'; end if;
  select invite_ttl_days into v_ttl from public.onboarding_settings;
  v_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  update public.business_applications
     set status = 'invited', invite_hash = encode(sha256(convert_to(v_token, 'UTF8')), 'hex'),
         invite_expires_at = now() + make_interval(days => coalesce(v_ttl, 7)), invites_sent = invites_sent + 1
   where id = p_app;
  insert into public.business_application_events(application_id, actor_id, kind, data)
  values (p_app, auth.uid(), 'invite', jsonb_build_object('n', v.invites_sent + 1));
  return v_token;
end; $$;

create or replace function public.cancel_business_invite(p_app uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_staff(array['admin','support']::public.platform_role[]) then raise exception 'forbidden'; end if;
  update public.business_applications set invite_hash = null, invite_expires_at = null, status = 'approved'
   where id = p_app and status = 'invited';
  if not found then raise exception 'no open invite'; end if;
  insert into public.business_application_events(application_id, actor_id, kind) values (p_app, auth.uid(), 'invite_cancelled');
end; $$;

create or replace function public.save_onboarding_settings(p_ttl int, p_require_tax boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_staff(array['admin']::public.platform_role[]) then raise exception 'forbidden'; end if;
  update public.onboarding_settings set invite_ttl_days = p_ttl, require_tax_id = p_require_tax, updated_at = now();
end; $$;

-- ---------------------------------------------------------------------------
-- Redeem (the applicant)
-- ---------------------------------------------------------------------------
/** What an invite link shows before sign-in: only the business name and whether it is still valid. */
create or replace function public.business_invite_info(p_token text)
returns table (business_name text, email_hint text, valid boolean) language sql stable security definer set search_path = public as $$
  select a.business_name,
         left(a.email::text, 2) || '•••@' || split_part(a.email::text, '@', 2),
         a.status = 'invited' and a.invite_expires_at > now()
    from public.business_applications a
   where a.invite_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
     and char_length(coalesce(p_token, '')) = 64;
$$;

create or replace function public.accept_business_invite(p_token text, p_slug text)
returns public.organizations language plpgsql security definer set search_path = public as $$
declare v public.business_applications; v_org public.organizations; v_email citext;
begin
  if auth.uid() is null then raise exception 'auth required'; end if;
  select * into v from public.business_applications
   where invite_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex') and char_length(coalesce(p_token, '')) = 64
   for update;
  if v.id is null or v.status <> 'invited' or v.invite_expires_at <= now() then raise exception 'invite invalid or expired'; end if;
  select email into v_email from public.profiles where id = auth.uid();
  if v_email is distinct from v.email then raise exception 'invite belongs to another email'; end if;
  v_org := public.create_organization(v.business_name, p_slug, v.business_types);
  perform set_config('tunnel.internal', 'on', true);
  update public.organizations set vendor_status = 'pending' where id = v_org.id returning * into v_org;
  perform set_config('tunnel.internal', '', true);
  -- the store still needs its own review before it goes public
  if v.legal_entity is not null and v.tax_id is not null and cardinality(v.category_ids) > 0 then
    insert into public.vendor_applications(org_id, submitted_by, legal_entity, legal_name, tax_id, owner_name, contact_email,
      contact_phone, business_types, category_ids, service_areas, website, about)
    values (v_org.id, auth.uid(), v.legal_entity, v.business_name, v.tax_id, v.contact_name, v.email,
      regexp_replace(v.phone, '[()]', '', 'g'), v.business_types, v.category_ids,
      case when v.area is null then '{}' else array[v.area] end, v.website, v.about);
  end if;
  update public.business_applications
     set status = 'joined', invite_hash = null, invite_expires_at = null, org_id = v_org.id, joined_by = auth.uid()
   where id = v.id;
  update public.profiles set phone = coalesce(phone, v.phone) where id = auth.uid();
  insert into public.business_application_events(application_id, actor_id, kind, data)
  values (v.id, auth.uid(), 'joined', jsonb_build_object('org', v_org.id));
  return v_org;
end; $$;

-- Invited applicants may create their account even while public sign-up is closed.
create or replace function public.signup_allowed(p_email text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.feature_flags where key = 'auth.signup_open' and enabled)
      or exists (select 1 from public.platform_admin_bootstrap where email = lower(p_email))
      or exists (select 1 from public.early_access where email = lower(p_email))
      or exists (select 1 from public.invitations where email = lower(p_email)
                 and accepted_at is null and revoked_at is null and expires_at > now())
      or exists (select 1 from public.business_applications where email = lower(p_email)
                 and status = 'invited' and invite_expires_at > now());
$$;

-- Keep the phone given at sign-up.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_locale public.app_locale;
begin
  if not public.signup_allowed(new.email) then
    raise exception 'signup closed' using errcode = 'P0001';
  end if;
  v_locale := case when new.raw_user_meta_data->>'locale' in ('he','ar','en')
                   then (new.raw_user_meta_data->>'locale')::public.app_locale else 'he' end;
  insert into public.profiles(id, email, full_name, locale, platform_role, phone)
  values (
    new.id, new.email,
    nullif(new.raw_user_meta_data->>'full_name', ''),
    v_locale,
    case when exists (select 1 from public.platform_admin_bootstrap b where b.email = new.email)
         then 'super_admin'::public.platform_role else 'none' end,
    case when coalesce(new.raw_user_meta_data->>'phone', '') ~ '^\+?[0-9 ()-]{9,20}$' then new.raw_user_meta_data->>'phone' end
  );
  return new;
end; $$;

-- grants: everything is revoked first, then opened deliberately
revoke execute on function public.submit_business_application(text, text, text, text, public.business_type[], uuid[], text, text, text, public.legal_entity, text, public.app_locale) from public;
revoke execute on function public.review_business_application(uuid, public.application_status, text) from public, anon;
revoke execute on function public.note_business_application(uuid, text) from public, anon;
revoke execute on function public.assign_business_application(uuid, uuid) from public, anon;
revoke execute on function public.issue_business_invite(uuid) from public, anon;
revoke execute on function public.cancel_business_invite(uuid) from public, anon;
revoke execute on function public.save_onboarding_settings(int, boolean) from public, anon;
revoke execute on function public.business_invite_info(text) from public;
revoke execute on function public.accept_business_invite(text, text) from public, anon;
revoke execute on function public.signup_allowed(text) from public;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
grant execute on function public.submit_business_application(text, text, text, text, public.business_type[], uuid[], text, text, text, public.legal_entity, text, public.app_locale) to anon, authenticated;
grant execute on function public.review_business_application(uuid, public.application_status, text) to authenticated;
grant execute on function public.note_business_application(uuid, text) to authenticated;
grant execute on function public.assign_business_application(uuid, uuid) to authenticated;
grant execute on function public.issue_business_invite(uuid) to authenticated;
grant execute on function public.cancel_business_invite(uuid) to authenticated;
grant execute on function public.save_onboarding_settings(int, boolean) to authenticated;
grant execute on function public.business_invite_info(text) to anon, authenticated;
grant execute on function public.accept_business_invite(text, text) to authenticated;
grant execute on function public.signup_allowed(text) to anon, authenticated;
