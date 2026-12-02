-- M27: TUNNEL Email & Communication Center.
-- Templates with versions in 3 languages (editable without code), an outbox queue with idempotency,
-- retries and delivery events, suppressions, marketing consent, per-user notification preferences,
-- in-app notifications, and DB triggers that turn real events into messages.
-- Nothing is sent from the database: the app's dispatcher sends through Resend only when it is configured,
-- tested and switched on — and never from the demo environment

-- ---------------------------------------------------------------------------
-- Templates
-- ---------------------------------------------------------------------------
create table public.email_templates (
  key text primary key check (key ~ '^[a-z][a-z0-9_.]{2,60}$'),
  category text not null check (category in ('account', 'orders', 'quotes', 'payments', 'projects', 'outdoor', 'marketing', 'business', 'support')),
  audience text not null check (audience in ('customer', 'business', 'staff', 'any')),
  essential boolean not null default false,          -- security/legal/transactional: cannot be switched off
  marketing boolean not null default false,          -- needs consent + unsubscribe
  sender text not null default 'notifications' check (sender in ('notifications', 'orders', 'billing', 'marketing', 'support', 'security')),
  enabled boolean not null default true,
  topic text not null,                               -- preference topic (see notification_preferences)
  variables text[] not null default '{}',
  sort int not null default 100,
  check (not (essential and marketing)),
  check (essential or enabled or true)
);
create table public.email_template_versions (
  id bigint generated always as identity primary key,
  template_key text not null references public.email_templates(key) on delete cascade,
  locale public.app_locale not null,
  version int not null default 0,                     -- 0 = next number (set by trigger)
  subject text not null check (char_length(subject) between 2 and 200),
  preheader text check (preheader is null or char_length(preheader) <= 200),
  heading text not null check (char_length(heading) between 2 and 200),
  body text not null check (char_length(body) between 2 and 6000),
  cta_label text check (cta_label is null or char_length(cta_label) <= 60),
  cta_path text check (cta_path is null or (cta_path ~ '^/[^\s]*$' and char_length(cta_path) <= 300)),
  source text not null default 'edited' check (source in ('default', 'edited', 'restored')),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (template_key, locale, version)
);
create index email_tv_current on public.email_template_versions(template_key, locale, version desc);

-- ---------------------------------------------------------------------------
-- Settings (singleton). 'connected' can only be written by the service role after a real API test.
-- ---------------------------------------------------------------------------
create table public.email_settings (
  id boolean primary key default true check (id),
  provider text not null default 'resend' check (provider in ('resend')),
  status text not null default 'not_configured' check (status in ('not_configured', 'failed', 'connected')),
  domain text check (domain is null or domain ~ '^[a-z0-9.-]{3,120}$'),
  domain_records jsonb not null default '[]',
  last_test_at timestamptz, last_error text check (last_error is null or char_length(last_error) <= 500),
  sending_enabled boolean not null default false,      -- master switch; off until Nader approves
  rate_per_minute int not null default 60 check (rate_per_minute between 1 and 600),
  from_notifications text not null default 'TUNNEL <notifications@tunnel.co.il>',
  from_orders text not null default 'TUNNEL Orders <orders@tunnel.co.il>',
  from_billing text not null default 'TUNNEL Billing <billing@tunnel.co.il>',
  from_marketing text not null default 'TUNNEL <news@tunnel.co.il>',
  from_support text not null default 'TUNNEL Support <support@tunnel.co.il>',
  from_security text not null default 'TUNNEL Security <security@tunnel.co.il>',
  reply_to text not null default 'support@tunnel.co.il',
  support_phone text not null default '',
  updated_at timestamptz not null default now()
);
insert into public.email_settings default values;

-- ---------------------------------------------------------------------------
-- Outbox, events, suppressions, consent
-- ---------------------------------------------------------------------------
create table public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  template_key text not null references public.email_templates(key),
  locale public.app_locale not null default 'he',
  to_email citext not null check (to_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  to_user uuid references public.profiles(id) on delete set null,
  org_id uuid references public.organizations(id) on delete set null,
  payload jsonb not null default '{}',
  dedupe_key text not null unique check (char_length(dedupe_key) <= 200),
  marketing boolean not null default false,
  status text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'delivered', 'opened', 'clicked', 'bounced', 'complained', 'failed', 'suppressed', 'blocked_demo', 'cancelled')),
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_error text check (last_error is null or char_length(last_error) <= 500),
  provider_id text,
  subject text,
  is_test boolean not null default false,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  updated_at timestamptz not null default now()
);
create index email_outbox_queue on public.email_outbox(next_attempt_at) where status = 'queued';
create index email_outbox_recent on public.email_outbox(created_at desc);
create index email_outbox_provider on public.email_outbox(provider_id) where provider_id is not null;
create trigger email_outbox_touch before update on public.email_outbox for each row execute function public.touch_updated_at();

create table public.email_events (
  id bigint generated always as identity primary key,
  outbox_id uuid references public.email_outbox(id) on delete cascade,
  provider_event_id text unique,
  type text not null check (type in ('sent', 'delivered', 'delivery_delayed', 'opened', 'clicked', 'bounced', 'complained', 'failed')),
  data jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index email_events_outbox on public.email_events(outbox_id);

create table public.email_suppressions (
  email citext primary key,
  reason text not null check (reason in ('bounce', 'complaint', 'manual', 'invalid')),
  note text check (note is null or char_length(note) <= 300),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table public.marketing_consents (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  consent boolean not null default false,
  source text not null default 'settings' check (source in ('signup', 'settings', 'unsubscribe_link', 'admin', 'complaint')),
  updated_at timestamptz not null default now()
);

-- per user, per topic, per channel. Missing row = default (on). Essential topics are always on for email.
create table public.notification_preferences (
  user_id uuid not null references public.profiles(id) on delete cascade,
  topic text not null check (topic ~ '^[a-z_]{2,40}$'),
  channel text not null check (channel in ('email', 'in_app', 'push')),
  enabled boolean not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, topic, channel)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  template_key text references public.email_templates(key) on delete set null,
  title text not null check (char_length(title) <= 200),
  body text check (body is null or char_length(body) <= 500),
  link text check (link is null or (link ~ '^/[^\s]*$' and char_length(link) <= 300)),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user on public.notifications(user_id, created_at desc);
create index notifications_unread on public.notifications(user_id) where read_at is null;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.email_templates enable row level security;
alter table public.email_template_versions enable row level security;
alter table public.email_settings enable row level security;
alter table public.email_outbox enable row level security;
alter table public.email_events enable row level security;
alter table public.email_suppressions enable row level security;
alter table public.marketing_consents enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.notifications enable row level security;

create policy email_templates_read on public.email_templates for select to authenticated using (true);
create policy email_templates_staff on public.email_templates for update to authenticated
  using (public.is_platform_staff(array['admin']::public.platform_role[])) with check (public.is_platform_staff(array['admin']::public.platform_role[]) and (enabled or not essential));
create policy email_tv_staff_read on public.email_template_versions for select to authenticated using (public.is_platform_staff(array['admin','support']::public.platform_role[]));
create policy email_tv_staff_ins on public.email_template_versions for insert to authenticated
  with check (public.is_platform_staff(array['admin']::public.platform_role[]) and created_by = auth.uid() and source in ('edited', 'restored'));
create policy email_settings_read on public.email_settings for select to authenticated using (public.is_platform_staff(array['admin','support']::public.platform_role[]));
create policy email_settings_upd on public.email_settings for update to authenticated
  using (public.is_platform_staff(array['admin']::public.platform_role[]))
  with check (public.is_platform_staff(array['admin']::public.platform_role[]));
create policy email_outbox_staff on public.email_outbox for select to authenticated using (public.is_platform_staff(array['admin','support']::public.platform_role[]));
create policy email_events_staff on public.email_events for select to authenticated using (public.is_platform_staff(array['admin','support']::public.platform_role[]));
create policy email_supp_staff on public.email_suppressions for all to authenticated
  using (public.is_platform_staff(array['admin','support']::public.platform_role[])) with check (public.is_platform_staff(array['admin','support']::public.platform_role[]));
create policy consents_own on public.marketing_consents for select to authenticated using (user_id = auth.uid() or public.is_platform_staff(array['admin','support']::public.platform_role[]));
create policy consents_own_upsert on public.marketing_consents for insert to authenticated with check (user_id = auth.uid() and source = 'settings');
create policy consents_own_update on public.marketing_consents for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and source = 'settings');
create policy prefs_own on public.notification_preferences for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_own on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_own_read on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Queueing (security definer; called by triggers and by the app)
-- ---------------------------------------------------------------------------
/** Is this topic/channel on for the user? Essential templates ignore preferences for email. */
create or replace function public.notify_allowed(p_user uuid, p_topic text, p_channel text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select enabled from public.notification_preferences where user_id = p_user and topic = p_topic and channel = p_channel), true);
$$;

/**
 * Queue one message for one user (email + in-app notification), respecting: template on/off, essential, preferences,
 * marketing consent, suppressions. Idempotent by dedupe key. Returns the outbox id or null when nothing was queued.
 */
create or replace function public.email_enqueue(p_template text, p_user uuid, p_payload jsonb, p_dedupe text, p_org uuid default null, p_email text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare t public.email_templates; v_email citext; v_locale public.app_locale; v_id uuid; v_title text; v_link text;
begin
  select * into t from public.email_templates where key = p_template;
  if t.key is null then raise exception 'unknown template %', p_template; end if;
  if p_user is not null then
    select email, locale into v_email, v_locale from public.profiles where id = p_user;
  end if;
  v_email := coalesce(p_email, v_email);
  v_locale := coalesce(v_locale, nullif(p_payload->>'locale', '')::public.app_locale, 'he');
  if v_email is null then return null; end if;
  -- in-app notification (non-marketing, when the user hasn't turned it off)
  if p_user is not null and not t.marketing and public.notify_allowed(p_user, t.topic, 'in_app') then
    select v.heading, v.cta_path into v_title, v_link from public.email_template_versions v
     where v.template_key = t.key and v.locale = v_locale order by v.version desc limit 1;
    insert into public.notifications(user_id, template_key, title, body, link)
    values (p_user, t.key, left(public.email_fill(coalesce(v_title, t.key), p_payload), 200), left(p_payload->>'summary', 500),
            nullif(public.email_fill(coalesce(nullif(p_payload->>'link', ''), v_link, ''), p_payload), ''));
  end if;
  if not t.enabled and not t.essential then return null; end if;
  if not t.essential and p_user is not null and not public.notify_allowed(p_user, t.topic, 'email') then return null; end if;
  if t.marketing and (p_user is null or not coalesce((select consent from public.marketing_consents where user_id = p_user), false)) then return null; end if;
  insert into public.email_outbox(template_key, locale, to_email, to_user, org_id, payload, dedupe_key, marketing, status, last_error)
  values (t.key, v_locale, v_email, p_user, p_org, coalesce(p_payload, '{}'), p_dedupe, t.marketing,
          case when exists (select 1 from public.email_suppressions s where s.email = v_email) then 'suppressed' else 'queued' end,
          case when exists (select 1 from public.email_suppressions s where s.email = v_email) then 'address suppressed' end)
  on conflict (dedupe_key) do nothing
  returning id into v_id;
  return v_id;
end; $$;

/** {{var}} replacement for in-app titles (the app renders emails with escaping). */
create or replace function public.email_fill(p_text text, p_payload jsonb)
returns text language plpgsql immutable as $$
declare k text; v text; r text := p_text;
begin
  for k, v in select key, value #>> '{}' from jsonb_each(coalesce(p_payload, '{}')) where jsonb_typeof(value) in ('string', 'number') loop
    r := replace(r, '{{' || k || '}}', coalesce(v, ''));
  end loop;
  return regexp_replace(r, '\{\{[a-z_]+\}\}', '', 'g');
end; $$;

/** Queue for every member of a workspace who holds a permission. */
create or replace function public.email_enqueue_org(p_template text, p_org uuid, p_permission text, p_payload jsonb, p_dedupe text)
returns int language plpgsql security definer set search_path = public as $$
declare m record; n int := 0;
begin
  for m in select ms.user_id from public.memberships ms join public.org_roles r on r.id = ms.role_id
            where ms.org_id = p_org and (r.permissions @> array['*'] or r.permissions @> array[p_permission]) loop
    if public.email_enqueue(p_template, m.user_id, p_payload, p_dedupe || ':' || m.user_id::text, p_org) is not null then n := n + 1; end if;
  end loop;
  return n;
end; $$;

-- ---------------------------------------------------------------------------
-- Automations: real events → messages
-- ---------------------------------------------------------------------------
create or replace function public.email_on_order()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_tpl text; v_payload jsonb; v_vendor text; v_buyer text;
begin
  select name into v_vendor from public.organizations where id = new.vendor_org_id;
  select name into v_buyer from public.organizations where id = new.buyer_org_id;
  v_payload := jsonb_build_object('order_id', new.id, 'order_number', new.number, 'vendor_name', v_vendor, 'buyer_name', v_buyer,
                                  'total', new.total, 'status', new.status, 'source', new.source);
  if tg_op = 'INSERT' then
    perform public.email_enqueue('order.received', new.buyer_user_id, v_payload || jsonb_build_object('link', '/orders/' || new.id), 'order.received:' || new.id, new.buyer_org_id);
    perform public.email_enqueue_org('business.new_order', new.vendor_org_id, 'orders.manage', v_payload || jsonb_build_object('link', '/app/' || (select slug from public.organizations where id = new.vendor_org_id) || '/orders/' || new.id), 'business.new_order:' || new.id);
    return new;
  end if;
  if new.status is not distinct from old.status then return new; end if;
  v_tpl := case new.status
    when 'accepted' then case when new.source = 'outdoor' then 'outdoor.campaign_confirmed' else 'order.accepted' end
    when 'in_production' then case when new.source = 'outdoor' then 'outdoor.installing' else 'order.in_production' end
    when 'ready' then case when new.fulfillment = 'pickup' then 'order.ready_pickup' else 'order.ready' end
    when 'shipped' then 'order.shipped'
    when 'delivered' then case when new.source = 'outdoor' then 'outdoor.installed' else 'order.delivered' end
    when 'completed' then case when new.source = 'outdoor' then 'outdoor.summary' else 'order.review_request' end
    when 'declined' then 'order.cancelled'
    when 'cancelled' then 'order.cancelled'
    else null end;
  if v_tpl is not null and exists (select 1 from public.email_templates where key = v_tpl) then
    perform public.email_enqueue(v_tpl, new.buyer_user_id, v_payload || jsonb_build_object('link', '/orders/' || new.id), v_tpl || ':' || new.id || ':' || new.status, new.buyer_org_id);
  end if;
  return new;
end; $$;
create trigger orders_email after insert or update of status on public.orders for each row execute function public.email_on_order();

create or replace function public.email_on_application()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_payload jsonb := jsonb_build_object('business_name', new.business_name, 'contact_name', new.contact_name, 'locale', new.locale);
begin
  if tg_op = 'INSERT' then
    perform public.email_enqueue('account.application_received', null, v_payload, 'application.received:' || new.id, null, new.email::text);
  elsif new.status is distinct from old.status then
    if new.status = 'rejected' then perform public.email_enqueue('account.application_rejected', null, v_payload, 'application.rejected:' || new.id, null, new.email::text);
    elsif new.status = 'needs_info' then perform public.email_enqueue('account.application_needs_info', null, v_payload, 'application.needs_info:' || new.id || ':' || now()::date, null, new.email::text);
    elsif new.status = 'approved' then perform public.email_enqueue('account.application_approved', null, v_payload, 'application.approved:' || new.id, null, new.email::text);
    end if;
  end if;
  return new;
end; $$;
create trigger business_applications_email after insert or update of status on public.business_applications for each row execute function public.email_on_application();

create or replace function public.email_on_proposal()
returns trigger language plpgsql security definer set search_path = public as $$
declare c public.outdoor_campaigns; v_vendor text; v_payload jsonb;
begin
  select * into c from public.outdoor_campaigns where id = new.campaign_id;
  select name into v_vendor from public.organizations where id = new.vendor_org_id;
  v_payload := jsonb_build_object('campaign_name', c.name, 'request_title', c.name, 'vendor_name', v_vendor, 'valid_until', new.valid_until, 'link', '/outdoor/campaigns/' || c.id);
  if tg_op = 'INSERT' then
    perform public.email_enqueue_org('outdoor.booking_request', new.vendor_org_id, 'orders.manage',
      v_payload || jsonb_build_object('link', '/app/' || (select slug from public.organizations where id = new.vendor_org_id) || '/outdoor/proposals/' || new.id), 'outdoor.request:' || new.id);
  elsif new.status = 'sent' and old.status is distinct from 'sent' then
    perform public.email_enqueue('quote.received', c.buyer_user_id, v_payload, 'outdoor.proposal_sent:' || new.id || ':' || coalesce(new.sent_at::text, ''), c.buyer_org_id);
  end if;
  return new;
end; $$;
create trigger outdoor_proposals_email after insert or update of status on public.outdoor_proposals for each row execute function public.email_on_proposal();

create or replace function public.email_on_pop()
returns trigger language plpgsql security definer set search_path = public as $$
declare o public.orders;
begin
  if new.status = 'approved' and old.status is distinct from 'approved' then
    select * into o from public.orders where id = new.order_id;
    perform public.email_enqueue('outdoor.proof_photo', o.buyer_user_id,
      jsonb_build_object('order_number', o.number, 'vendor_name', (select name from public.organizations where id = o.vendor_org_id), 'link', '/orders/' || o.id),
      'outdoor.proof:' || new.file_id, o.buyer_org_id);
  end if;
  return new;
end; $$;
create trigger outdoor_pop_email after update of status on public.outdoor_pop_photos for each row execute function public.email_on_pop();

create or replace function public.email_on_task()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.assignee_id is not null and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id) and new.assignee_id is distinct from auth.uid() then
    perform public.email_enqueue('business.new_task', new.assignee_id,
      jsonb_build_object('task_title', new.title, 'due_date', new.due_date, 'link', '/app/' || (select slug from public.organizations where id = new.org_id) || '/tasks'),
      'task.assigned:' || new.id || ':' || new.assignee_id, new.org_id);
  end if;
  return new;
end; $$;
create trigger tasks_email after insert or update of assignee_id on public.tasks for each row execute function public.email_on_task();

-- grants
revoke execute on function public.email_enqueue(text, uuid, jsonb, text, uuid, text) from public, anon, authenticated;
revoke execute on function public.email_enqueue_org(text, uuid, text, jsonb, text) from public, anon, authenticated;
revoke execute on function public.notify_allowed(uuid, text, text) from public, anon;
grant execute on function public.notify_allowed(uuid, text, text) to authenticated;
revoke execute on function public.email_on_order() from public, anon, authenticated;
revoke execute on function public.email_on_application() from public, anon, authenticated;
revoke execute on function public.email_on_proposal() from public, anon, authenticated;
revoke execute on function public.email_on_pop() from public, anon, authenticated;
revoke execute on function public.email_on_task() from public, anon, authenticated;

/** Staff: queue a test send of a template to themselves (marked as a test). */
create or replace function public.email_queue_test(p_template text, p_locale public.app_locale, p_payload jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_email citext;
begin
  if not public.is_platform_staff(array['admin']::public.platform_role[]) then raise exception 'forbidden'; end if;
  select email into v_email from public.profiles where id = auth.uid();
  insert into public.email_outbox(template_key, locale, to_email, to_user, payload, dedupe_key, is_test, status)
  values (p_template, p_locale, v_email, auth.uid(), coalesce(p_payload, '{}'), 'test:' || gen_random_uuid(), true,
          case when exists (select 1 from public.email_suppressions s where s.email = v_email) then 'suppressed' else 'queued' end)
  returning id into v_id;
  perform public.log_audit(null, 'email.test', 'email_template', p_template, jsonb_build_object('locale', p_locale));
  return v_id;
end; $$;
/** Staff: send a failed/bounced message again (new outbox row, same content). */
create or replace function public.email_retry(p_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare o public.email_outbox; v_id uuid;
begin
  if not public.is_platform_staff(array['admin','support']::public.platform_role[]) then raise exception 'forbidden'; end if;
  select * into o from public.email_outbox where id = p_id;
  if o.id is null or o.status not in ('failed', 'bounced', 'cancelled', 'blocked_demo', 'suppressed') then raise exception 'cannot retry'; end if;
  if exists (select 1 from public.email_suppressions s where s.email = o.to_email) then raise exception 'address suppressed'; end if;
  insert into public.email_outbox(template_key, locale, to_email, to_user, org_id, payload, dedupe_key, marketing, is_test)
  values (o.template_key, o.locale, o.to_email, o.to_user, o.org_id, o.payload, 'retry:' || o.id || ':' || gen_random_uuid(), o.marketing, o.is_test)
  returning id into v_id;
  perform public.log_audit(null, 'email.retry', 'email_outbox', p_id::text, '{}');
  return v_id;
end; $$;
revoke execute on function public.email_queue_test(text, public.app_locale, jsonb) from public, anon;
revoke execute on function public.email_retry(uuid) from public, anon;
grant execute on function public.email_queue_test(text, public.app_locale, jsonb) to authenticated;
grant execute on function public.email_retry(uuid) to authenticated;

/** Dispatcher (service role only): atomically claim due messages, oldest first. */
create or replace function public.email_claim(p_limit int)
returns setof public.email_outbox language sql security definer set search_path = public as $$
  update public.email_outbox o set status = 'sending', attempts = o.attempts + 1
   where o.id in (select id from public.email_outbox where status = 'queued' and next_attempt_at <= now()
                   order by next_attempt_at limit greatest(1, least(p_limit, 600)) for update skip locked)
  returning o.*;
$$;
/** Dispatcher in the demo: nothing leaves the building. */
create or replace function public.email_block_demo()
returns int language sql security definer set search_path = public as $$
  with u as (update public.email_outbox set status = 'blocked_demo', last_error = 'demo: sending is disabled' where status = 'queued' returning 1)
  select count(*)::int from u;
$$;
revoke execute on function public.email_claim(int) from public, anon, authenticated;
revoke execute on function public.email_block_demo() from public, anon, authenticated;
grant execute on function public.email_claim(int) to service_role;
grant execute on function public.email_block_demo() to service_role;

-- ---------------------------------------------------------------------------
-- Versions get the next number; every change in the Email Center is audited.
-- ---------------------------------------------------------------------------
create or replace function public.email_tv_number()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.version = 0 then
    perform pg_advisory_xact_lock(hashtext('email_tv:' || new.template_key || ':' || new.locale));
    select coalesce(max(version), 0) + 1 into new.version from public.email_template_versions where template_key = new.template_key and locale = new.locale;
  end if;
  return new;
end; $$;
create trigger email_tv_number before insert on public.email_template_versions for each row execute function public.email_tv_number();

create or replace function public.email_audit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return coalesce(new, old); end if;   -- system jobs (dispatcher, webhooks) are logged in email_events
  if tg_table_name = 'email_template_versions' then
    perform public.log_audit(null, 'email.template_' || new.source, 'email_template', new.template_key, jsonb_build_object('locale', new.locale, 'version', new.version));
  elsif tg_table_name = 'email_templates' then
    perform public.log_audit(null, case when new.enabled then 'email.template_enabled' else 'email.template_disabled' end, 'email_template', new.key, '{}');
  elsif tg_table_name = 'email_settings' then
    perform public.log_audit(null, 'email.settings', 'email_settings', 'settings',
      jsonb_build_object('sending_enabled', new.sending_enabled, 'domain', new.domain, 'rate_per_minute', new.rate_per_minute));
  elsif tg_table_name = 'email_suppressions' then
    perform public.log_audit(null, case when tg_op = 'INSERT' then 'email.suppress' else 'email.unsuppress' end, 'email_suppression', coalesce(new.email, old.email)::text, '{}');
  end if;
  return coalesce(new, old);
end; $$;
create trigger email_tv_audit after insert on public.email_template_versions for each row execute function public.email_audit();
create trigger email_templates_audit after update of enabled on public.email_templates for each row execute function public.email_audit();
create trigger email_settings_audit after update on public.email_settings for each row execute function public.email_audit();
create trigger email_supp_audit after insert or delete on public.email_suppressions for each row execute function public.email_audit();
create trigger email_settings_touch before update on public.email_settings for each row execute function public.touch_updated_at();
revoke execute on function public.email_audit() from public, anon, authenticated;
revoke execute on function public.email_tv_number() from public, anon, authenticated;

/** Connection status is written only by the server after a real API test (service role, no auth.uid()); sending needs 'connected'. */
create or replace function public.email_settings_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null and (new.status is distinct from old.status or new.last_test_at is distinct from old.last_test_at
                                 or new.domain_records is distinct from old.domain_records or new.last_error is distinct from old.last_error) then
    raise exception 'connection status is set by the connection test only';
  end if;
  if auth.uid() is not null and new.domain is distinct from old.domain and new.status = 'connected' then
    new.status := 'not_configured'; new.sending_enabled := false;   -- a new domain must be tested again
  end if;
  if new.sending_enabled and new.status <> 'connected' then
    raise exception 'sending can be enabled only after a successful connection test';
  end if;
  return new;
end; $$;
create trigger email_settings_guard before update on public.email_settings for each row execute function public.email_settings_guard();

-- ---------------------------------------------------------------------------
-- More automations: quote requests and quotes, support, reviews
-- ---------------------------------------------------------------------------
create or replace function public.email_on_rfq()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.target_vendor_id is not null then
    perform public.email_enqueue_org('quote.request_new', new.target_vendor_id, 'orders.manage',
      jsonb_build_object('request_title', new.title, 'buyer_name', (select name from public.organizations where id = new.buyer_org_id),
                         'link', '/app/' || (select slug from public.organizations where id = new.target_vendor_id) || '/requests'),
      'rfq.new:' || new.id);
  end if;
  return new;
end; $$;
create trigger quote_requests_email after insert on public.quote_requests for each row execute function public.email_on_rfq();

create or replace function public.email_on_quote()
returns trigger language plpgsql security definer set search_path = public as $$
declare r public.quote_requests; v_payload jsonb;
begin
  select * into r from public.quote_requests where id = new.request_id;
  v_payload := jsonb_build_object('request_title', r.title, 'vendor_name', (select name from public.organizations where id = new.vendor_org_id),
    'buyer_name', (select name from public.organizations where id = r.buyer_org_id), 'valid_until', new.valid_until, 'total', new.price);
  if tg_op = 'INSERT' then
    perform public.email_enqueue('quote.received', r.buyer_user_id, v_payload || jsonb_build_object('link', '/quotes/' || r.id), 'quote.received:' || new.id, r.buyer_org_id);
  elsif new.status is distinct from old.status and new.status in ('accepted', 'rejected') then
    perform public.email_enqueue_org(case when new.status = 'accepted' then 'quote.accepted' else 'quote.declined' end, new.vendor_org_id, 'orders.manage',
      v_payload || jsonb_build_object('link', '/app/' || (select slug from public.organizations where id = new.vendor_org_id) || '/requests'), 'quote.' || new.status || ':' || new.id);
  end if;
  return new;
end; $$;
create trigger quotes_email after insert or update of status on public.quotes for each row execute function public.email_on_quote();

create or replace function public.email_on_ticket_message()
returns trigger language plpgsql security definer set search_path = public as $$
declare tk public.support_tickets;
begin
  if new.internal or not new.is_staff then return new; end if;   -- customers hear about staff replies only, never internal notes
  select * into tk from public.support_tickets where id = new.ticket_id;
  perform public.email_enqueue('support.reply', tk.created_by,
    jsonb_build_object('ticket_number', 'S-' || tk.number, 'subject', tk.subject, 'preview', left(new.body, 160),
                       'link', '/app/' || (select slug from public.organizations where id = tk.org_id) || '/support'),
    'support.reply:' || new.id, tk.org_id);
  return new;
end; $$;
create trigger ticket_messages_email after insert on public.ticket_messages for each row execute function public.email_on_ticket_message();

create or replace function public.email_on_ticket()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_payload jsonb := jsonb_build_object('ticket_number', 'S-' || new.number, 'subject', new.subject,
  'link', '/app/' || (select slug from public.organizations where id = new.org_id) || '/support');
begin
  if tg_op = 'INSERT' then
    perform public.email_enqueue('support.opened', new.created_by, v_payload, 'support.opened:' || new.id, new.org_id);
  elsif new.status is distinct from old.status then
    if new.status = 'waiting_customer' then perform public.email_enqueue('support.need_info', new.created_by, v_payload || jsonb_build_object('note', new.subject), 'support.need_info:' || new.id || ':' || now(), new.org_id);
    elsif new.status in ('resolved', 'closed') then perform public.email_enqueue('support.closed', new.created_by, v_payload, 'support.closed:' || new.id || ':' || new.status, new.org_id);
    end if;
  end if;
  return new;
end; $$;
create trigger support_tickets_email after insert or update of status on public.support_tickets for each row execute function public.email_on_ticket();

create or replace function public.email_on_review()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.email_enqueue_org('business.new_review', new.vendor_org_id, 'orders.manage',
    jsonb_build_object('stars', new.rating, 'preview', left(coalesce(new.body, ''), 140), 'buyer_name', (select name from public.organizations where id = new.buyer_org_id),
                       'link', '/app/' || (select slug from public.organizations where id = new.vendor_org_id) || '/orders/' || new.order_id),
    'review.new:' || new.id);
  return new;
end; $$;
create trigger reviews_email after insert on public.reviews for each row execute function public.email_on_review();
revoke execute on function public.email_on_rfq() from public, anon, authenticated;
revoke execute on function public.email_on_quote() from public, anon, authenticated;
revoke execute on function public.email_on_ticket_message() from public, anon, authenticated;
revoke execute on function public.email_on_ticket() from public, anon, authenticated;
revoke execute on function public.email_on_review() from public, anon, authenticated;
