-- M63 — Internal approvals (Y4.7), automations and reminders (Y4.9), usage rights for media (Y4.10).

-- ───────────── Approvals ─────────────
-- Any member asks (an expense, a discount, a quote, a purchase…); owners and roles with "approvals.decide" decide.
create table if not exists public.approval_requests (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  kind text not null check (kind in ('expense', 'discount', 'quote', 'purchase', 'document', 'time_off', 'other')),
  title text not null check (char_length(title) between 2 and 140),
  details text check (char_length(details) <= 2000),
  amount int check (amount is null or amount between 0 and 1000000000),
  project_id uuid references public.projects(id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  requested_by uuid not null references public.profiles(id) default auth.uid(),
  decided_by uuid references public.profiles(id),
  decided_at timestamptz,
  decision_note text check (char_length(decision_note) <= 1000),
  created_at timestamptz not null default now()
);
create index if not exists approval_requests_org on public.approval_requests(org_id, status, created_at desc);
alter table public.approval_requests enable row level security;
-- members see their own requests; deciders see all of the business
drop policy if exists approvals_read on public.approval_requests;
create policy approvals_read on public.approval_requests for select to authenticated
  using (public.is_org_member(org_id) and (requested_by = auth.uid() or public.has_org_permission(org_id, 'approvals.decide')));
-- writes only through the functions below

update public.role_templates set permissions = array_append(permissions, 'approvals.decide')
 where key in ('manager', 'finance') and not ('approvals.decide' = any(permissions));
update public.org_roles set permissions = array_append(permissions, 'approvals.decide')
 where is_system and key in ('manager', 'finance') and not ('approvals.decide' = any(permissions));

create or replace function public.request_approval(p_org uuid, p_kind text, p_title text, p_details text, p_amount int, p_project uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not public.is_org_member(p_org) then raise exception 'forbidden'; end if;
  if (select count(*) from public.approval_requests where requested_by = auth.uid() and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'too many requests'; end if;
  if p_project is not null and not exists (select 1 from public.projects where id = p_project and org_id = p_org) then raise exception 'forbidden'; end if;
  insert into public.approval_requests(org_id, kind, title, details, amount, project_id)
  values (p_org, p_kind, trim(p_title), nullif(trim(p_details), ''), p_amount, p_project) returning id into v;
  perform public.email_enqueue_org('business.approval_requested', p_org, 'approvals.decide',
    jsonb_build_object('title', trim(p_title), 'requester', (select coalesce(full_name, email::text) from public.profiles where id = auth.uid()),
      'link', '/app/' || (select slug from public.organizations where id = p_org) || '/approvals'), 'approval:' || v);
  return v;
end $$;

create or replace function public.decide_approval(p_id uuid, p_decision text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare r public.approval_requests;
begin
  select * into r from public.approval_requests where id = p_id for update;
  if r.id is null or not public.has_org_permission(r.org_id, 'approvals.decide') then raise exception 'forbidden'; end if;
  if r.status <> 'pending' then raise exception 'already decided'; end if;
  if r.requested_by = auth.uid() and not exists (select 1 from public.memberships m join public.org_roles x on x.id = m.role_id
       where m.org_id = r.org_id and m.user_id = auth.uid() and x.key = 'owner') then
    raise exception 'cannot approve own request'; end if;
  if p_decision not in ('approved', 'rejected') then raise exception 'invalid decision'; end if;
  if p_decision = 'rejected' and coalesce(trim(p_note), '') = '' then raise exception 'reason required'; end if;
  update public.approval_requests set status = p_decision, decided_by = auth.uid(), decided_at = now(), decision_note = nullif(trim(p_note), '') where id = p_id;
  perform public.email_enqueue('business.approval_decided', r.requested_by,
    jsonb_build_object('title', r.title, 'decision', p_decision, 'note', coalesce(trim(p_note), ''),
      'link', '/app/' || (select slug from public.organizations where id = r.org_id) || '/approvals'), 'approval-decided:' || p_id, r.org_id);
  insert into public.audit_logs(org_id, actor_id, action, entity, entity_id, data)
  values (r.org_id, auth.uid(), 'approval.' || p_decision, 'approval_request', p_id, jsonb_build_object('title', r.title, 'amount', r.amount));
end $$;

create or replace function public.cancel_approval(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  update public.approval_requests set status = 'cancelled' where id = p_id and requested_by = auth.uid() and status = 'pending';
  if not found then raise exception 'forbidden'; end if;
end $$;

-- ───────────── Usage rights ─────────────
create table if not exists public.media_rights (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  title text not null check (char_length(title) between 2 and 140),
  media_kind text not null check (media_kind in ('image', 'video', 'music', 'font', 'text', 'design', 'other')),
  source text not null check (source in ('own', 'client', 'stock', 'licensed', 'creator', 'ai')),
  licensor text check (char_length(licensor) <= 140),
  license text check (char_length(license) <= 300),
  usage_scope text check (char_length(usage_scope) <= 500),
  territories text check (char_length(territories) <= 140),
  starts_on date,
  expires_on date,
  contact_id uuid references public.contacts(id) on delete set null,
  project_id uuid references public.projects(id) on delete set null,
  reference_url text check (reference_url is null or reference_url ~ '^https?://'),
  notes text check (char_length(notes) <= 1000),
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  check (expires_on is null or starts_on is null or expires_on >= starts_on)
);
create index if not exists media_rights_org on public.media_rights(org_id, expires_on);
alter table public.media_rights enable row level security;
drop policy if exists media_rights_read on public.media_rights;
create policy media_rights_read on public.media_rights for select to authenticated
  using (public.has_org_permission(org_id, 'projects.view') or public.has_org_permission(org_id, 'brand.manage') or public.has_org_permission(org_id, 'social.view'));
drop policy if exists media_rights_write on public.media_rights;
create policy media_rights_write on public.media_rights for all to authenticated
  using (public.has_org_permission(org_id, 'brand.manage') or public.has_org_permission(org_id, 'projects.manage'))
  with check (public.has_org_permission(org_id, 'brand.manage') or public.has_org_permission(org_id, 'projects.manage'));

-- ───────────── Automations ─────────────
-- A fixed set of recipes a business turns on and tunes; the daily run and an order trigger carry them out.
create table if not exists public.org_automations (
  org_id uuid not null references public.organizations(id) on delete cascade,
  recipe text not null check (recipe in ('task_due', 'invoice_overdue', 'deal_idle', 'new_order_task', 'rights_expiring', 'approval_waiting')),
  enabled boolean not null default true,
  days int not null default 3 check (days between 1 and 90),
  updated_at timestamptz not null default now(),
  primary key (org_id, recipe)
);
alter table public.org_automations enable row level security;
drop policy if exists automations_read on public.org_automations;
create policy automations_read on public.org_automations for select to authenticated using (public.is_org_member(org_id));
drop policy if exists automations_write on public.org_automations;
create policy automations_write on public.org_automations for all to authenticated
  using (public.has_org_permission(org_id, 'org.manage')) with check (public.has_org_permission(org_id, 'org.manage'));

create table if not exists public.automation_runs (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.organizations(id) on delete cascade,
  recipe text not null,
  target uuid,
  dedupe text not null unique,
  created_at timestamptz not null default now()
);
create index if not exists automation_runs_org on public.automation_runs(org_id, created_at desc);
alter table public.automation_runs enable row level security;
drop policy if exists automation_runs_read on public.automation_runs;
create policy automation_runs_read on public.automation_runs for select to authenticated using (public.has_org_permission(org_id, 'org.manage'));

/** A recipe's setting for a business: off unless the business turned it on (defaults are offered in the screen). */
create or replace function public.automation_on(p_org uuid, p_recipe text, out on_ boolean, out days int)
language sql stable security definer set search_path = public as $$
  select coalesce(a.enabled, false), coalesce(a.days, 3) from (select 1) x
    left join public.org_automations a on a.org_id = p_org and a.recipe = p_recipe
$$;

create or replace function public.automation_note(p_org uuid, p_recipe text, p_target uuid, p_dedupe text, p_user uuid, p_perm text, p_payload jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  insert into public.automation_runs(org_id, recipe, target, dedupe) values (p_org, p_recipe, p_target, p_dedupe) on conflict (dedupe) do nothing;
  if not found then return false; end if;
  if p_user is not null then perform public.email_enqueue('business.automation', p_user, p_payload, 'auto:' || p_dedupe, p_org);
  else perform public.email_enqueue_org('business.automation', p_org, p_perm, p_payload, 'auto:' || p_dedupe); end if;
  return true;
end $$;

/** Daily: run every enabled recipe once per item and day window. Returns how many alerts were made. */
create or replace function public.automations_run(p_today date default (now() at time zone 'Asia/Jerusalem')::date)
returns int language plpgsql security definer set search_path = public as $$
declare a record; r record; n int := 0; slug text;
begin
  for a in select x.*, o.slug from public.org_automations x join public.organizations o on o.id = x.org_id and o.status = 'active' where x.enabled loop
    slug := a.slug;
    if a.recipe = 'task_due' then
      for r in select t.id, t.title, t.assignee_id, t.due_date from public.tasks t
                where t.org_id = a.org_id and t.completed_at is null and t.assignee_id is not null and t.due_date between p_today and p_today + a.days loop
        if public.automation_note(a.org_id, a.recipe, r.id, 'task_due:' || r.id || ':' || r.due_date, r.assignee_id, null,
             jsonb_build_object('recipe', 'task_due', 'title', r.title, 'date', r.due_date, 'link', '/app/' || slug || '/tasks')) then n := n + 1; end if;
      end loop;
    elsif a.recipe = 'invoice_overdue' then
      for r in select d.id, d.number, d.total, d.due_date from public.biz_documents d
                where d.org_id = a.org_id and d.kind = 'invoice_record' and d.status = 'sent' and d.due_date is not null and d.due_date <= p_today - a.days loop
        if public.automation_note(a.org_id, a.recipe, r.id, 'invoice_overdue:' || r.id, null, 'finance.view',
             jsonb_build_object('recipe', 'invoice_overdue', 'title', '#' || r.number, 'date', r.due_date, 'link', '/app/' || slug || '/documents/' || r.id)) then n := n + 1; end if;
      end loop;
    elsif a.recipe = 'deal_idle' then
      for r in select d.id, d.title, coalesce(d.owner_id, d.created_by) as who, d.updated_at from public.deals d
                where d.org_id = a.org_id and d.stage not in ('won', 'lost') and d.updated_at < p_today - a.days loop
        if public.automation_note(a.org_id, a.recipe, r.id, 'deal_idle:' || r.id || ':' || r.updated_at::date, r.who, 'clients.view',
             jsonb_build_object('recipe', 'deal_idle', 'title', r.title, 'date', r.updated_at::date, 'link', '/app/' || slug || '/clients/pipeline')) then n := n + 1; end if;
      end loop;
    elsif a.recipe = 'rights_expiring' then
      for r in select m.id, m.title, m.expires_on from public.media_rights m
                where m.org_id = a.org_id and m.expires_on between p_today and p_today + a.days loop
        if public.automation_note(a.org_id, a.recipe, r.id, 'rights:' || r.id || ':' || r.expires_on, null, 'brand.manage',
             jsonb_build_object('recipe', 'rights_expiring', 'title', r.title, 'date', r.expires_on, 'link', '/app/' || slug || '/rights')) then n := n + 1; end if;
      end loop;
    elsif a.recipe = 'approval_waiting' then
      for r in select q.id, q.title, q.created_at from public.approval_requests q
                where q.org_id = a.org_id and q.status = 'pending' and q.created_at::date <= p_today - a.days loop
        if public.automation_note(a.org_id, a.recipe, r.id, 'approval_waiting:' || r.id, null, 'approvals.decide',
             jsonb_build_object('recipe', 'approval_waiting', 'title', r.title, 'date', r.created_at::date, 'link', '/app/' || slug || '/approvals')) then n := n + 1; end if;
      end loop;
    end if;
  end loop;
  return n;
end $$;

/** new_order_task: a new marketplace order creates a preparation task right away. */
create or replace function public.automation_new_order() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select on_ from public.automation_on(new.vendor_org_id, 'new_order_task')) then
    insert into public.tasks(org_id, title, description, priority, due_date, created_by)
    values (new.vendor_org_id, 'הכנת הזמנה ' || coalesce(new.number, ''), 'נוצרה אוטומטית מהזמנה חדשה', 'high',
            (now() at time zone 'Asia/Jerusalem')::date + greatest(coalesce(new.lead_days, 1) - 1, 0),
            (select created_by from public.organizations where id = new.vendor_org_id));
    insert into public.automation_runs(org_id, recipe, target, dedupe) values (new.vendor_org_id, 'new_order_task', new.id, 'new_order_task:' || new.id) on conflict do nothing;
  end if;
  return new;
end $$;
drop trigger if exists orders_automation_new_order on public.orders;
create trigger orders_automation_new_order after insert on public.orders for each row execute function public.automation_new_order();

-- e-mail and in-app templates
insert into public.email_templates(key, category, audience, essential, marketing, sender, topic, variables, sort) values
  ('business.approval_requested', 'business', 'business', false, false, 'notifications', 'team', array['title', 'requester']::text[], 240),
  ('business.approval_decided', 'business', 'business', false, false, 'notifications', 'team', array['title', 'decision', 'note']::text[], 241),
  ('business.automation', 'business', 'business', false, false, 'notifications', 'team', array['recipe', 'title', 'date']::text[], 242)
on conflict (key) do nothing;
insert into public.email_template_versions(template_key, locale, version, subject, preheader, heading, body, cta_label, cta_path, source) values
  ('business.approval_requested', 'he', 1, 'בקשת אישור: {{title}}', '{{requester}} מחכה להחלטה', 'בקשת אישור: {{title}}', '{{requester}} ביקש/ה אישור: {{title}}.', 'לבקשה', null, 'default'),
  ('business.approval_requested', 'ar', 1, 'طلب موافقة: {{title}}', '{{requester}} ينتظر القرار', 'طلب موافقة: {{title}}', 'طلب {{requester}} الموافقة على: {{title}}.', 'للطلب', null, 'default'),
  ('business.approval_requested', 'en', 1, 'Approval request: {{title}}', '{{requester}} is waiting for a decision', 'Approval request: {{title}}', '{{requester}} asked for approval: {{title}}.', 'Open request', null, 'default'),
  ('business.approval_decided', 'he', 1, 'הבקשה שלך: {{title}}', 'התקבלה החלטה', 'הבקשה שלך: {{title}}', 'הבקשה "{{title}}" עודכנה. {{note}}', 'לפרטים', null, 'default'),
  ('business.approval_decided', 'ar', 1, 'طلبك: {{title}}', 'صدر قرار', 'طلبك: {{title}}', 'تم تحديث الطلب "{{title}}". {{note}}', 'للتفاصيل', null, 'default'),
  ('business.approval_decided', 'en', 1, 'Your request: {{title}}', 'A decision was made', 'Your request: {{title}}', 'The request "{{title}}" was updated. {{note}}', 'Details', null, 'default'),
  ('business.automation', 'he', 1, 'תזכורת: {{title}}', 'תזכורת אוטומטית', 'תזכורת: {{title}}', 'תזכורת אוטומטית עבור: {{title}} ({{date}}).', 'לפתיחה', null, 'default'),
  ('business.automation', 'ar', 1, 'تذكير: {{title}}', 'تذكير تلقائي', 'تذكير: {{title}}', 'تذكير تلقائي لـ: {{title}} ({{date}}).', 'فتح', null, 'default'),
  ('business.automation', 'en', 1, 'Reminder: {{title}}', 'Automatic reminder', 'Reminder: {{title}}', 'Automatic reminder for: {{title}} ({{date}}).', 'Open', null, 'default')
on conflict (template_key, locale, version) do update set heading = excluded.heading;

do $x$ begin
  if to_regclass('cron.job') is null then return; end if;
  perform cron.unschedule(jobid) from cron.job where jobname = 'tunnel-automations';
  perform cron.schedule('tunnel-automations', '41 5 * * *', 'select public.automations_run()');
end $x$;

revoke execute on function public.automations_run(date) from public, anon, authenticated;
revoke execute on function public.automation_note(uuid, text, uuid, text, uuid, text, jsonb) from public, anon, authenticated;
revoke execute on function public.automation_new_order() from public, anon, authenticated;
revoke execute on function public.request_approval(uuid, text, text, text, int, uuid) from public, anon;
revoke execute on function public.decide_approval(uuid, text, text) from public, anon;
revoke execute on function public.cancel_approval(uuid) from public, anon;
grant execute on function public.request_approval(uuid, text, text, text, int, uuid) to authenticated;
grant execute on function public.decide_approval(uuid, text, text) to authenticated;
grant execute on function public.cancel_approval(uuid) to authenticated;

select public.mfa_gate_all();
notify pgrst, 'reload schema';
