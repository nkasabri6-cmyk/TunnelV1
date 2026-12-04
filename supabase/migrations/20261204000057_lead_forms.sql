-- M57: lead forms, UTM links and conversion measurement for businesses (16.6, 16.7, 16.9, 16.10, 16.18).
--   A business publishes a simple lead page (/f/<business>/<form>) with a title, intro and a form. Each submission
--   becomes a lead in its CRM (contact + deal in the pipeline) with where it came from (UTM source/medium/campaign,
--   referrer). The business builds UTM links for its campaigns and sees, per source and campaign: leads, won deals,
--   conversion rate, won value — and cost per customer from its own recorded marketing expenses.
--   Anti-spam: a hidden field, at most 5 submissions an hour from the same visitor fingerprint per form.

create table public.lead_forms (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 40),
  title text not null check (char_length(title) between 2 and 120),
  intro text check (intro is null or char_length(intro) <= 1000),
  ask_email boolean not null default true,
  ask_message boolean not null default true,
  thank_you text check (thank_you is null or char_length(thank_you) <= 300),
  deal_title text check (deal_title is null or char_length(deal_title) <= 120),
  active boolean not null default true,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  unique (org_id, slug)
);
alter table public.lead_forms enable row level security;
create policy lead_forms_team on public.lead_forms for all to authenticated
  using (public.has_org_permission(org_id, 'clients.view'))
  with check (public.has_org_permission(org_id, 'clients.manage'));

create table public.lead_submissions (
  id uuid primary key default gen_random_uuid(),
  form_id uuid not null references public.lead_forms(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  contact_id uuid references public.contacts(id) on delete set null,
  deal_id uuid references public.deals(id) on delete set null,
  utm_source text check (utm_source is null or char_length(utm_source) <= 80),
  utm_medium text check (utm_medium is null or char_length(utm_medium) <= 80),
  utm_campaign text check (utm_campaign is null or char_length(utm_campaign) <= 120),
  referrer text check (referrer is null or char_length(referrer) <= 300),
  visitor_hash text,
  created_at timestamptz not null default now()
);
create index lead_submissions_org on public.lead_submissions(org_id, created_at desc);
create index lead_submissions_rate on public.lead_submissions(form_id, visitor_hash, created_at);
alter table public.lead_submissions enable row level security;
create policy lead_submissions_team on public.lead_submissions for select to authenticated using (public.has_org_permission(org_id, 'clients.view'));

-- the business is told about every new lead (in-app; by email once sending is on)
insert into public.email_templates(key, category, audience, essential, marketing, sender, topic, variables, sort) values
  ('business.new_lead', 'business', 'business', false, false, 'notifications', 'business_orders', array['lead_name', 'form_title', 'source']::text[], 95)
on conflict (key) do nothing;
insert into public.email_template_versions(template_key, locale, version, subject, preheader, heading, body, cta_label, cta_path, source) values
  ('business.new_lead', 'he', 1, 'ליד חדש: {{lead_name}}', 'ליד חדש מהטופס {{form_title}}', 'ליד חדש', '{{lead_name}} השאיר/ה פרטים בטופס {{form_title}} (מקור: {{source}}).', 'לליד', null, 'default'),
  ('business.new_lead', 'ar', 1, 'عميل محتمل جديد: {{lead_name}}', 'عميل محتمل من نموذج {{form_title}}', 'عميل محتمل جديد', 'ترك {{lead_name}} تفاصيله في نموذج {{form_title}} (المصدر: {{source}}).', 'إلى العميل', null, 'default'),
  ('business.new_lead', 'en', 1, 'New lead: {{lead_name}}', 'A new lead from {{form_title}}', 'New lead', '{{lead_name}} left details on {{form_title}} (source: {{source}}).', 'Open lead', null, 'default')
on conflict do nothing;

/** Public: the form of a live business, if active. */
create or replace function public.lead_form_public(p_org_slug text, p_form text)
returns table(id uuid, org_name text, org_slug text, title text, intro text, ask_email boolean, ask_message boolean, thank_you text, logo_url text)
language sql stable security definer set search_path = public as $$
  select f.id, o.name, o.slug, f.title, f.intro, f.ask_email, f.ask_message, f.thank_you, o.logo_url
  from public.lead_forms f join public.organizations o on o.id = f.org_id
  where o.slug = p_org_slug and f.slug = p_form and f.active and public.is_public_vendor(o.id);
$$;

/** Public: a submission becomes a lead (contact + deal) with its source. */
create or replace function public.submit_lead_form(p_form uuid, p_name text, p_phone text, p_email text, p_message text,
  p_utm jsonb default '{}', p_referrer text default null, p_visitor text default null, p_trap text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare f public.lead_forms; c uuid; d uuid; v_src text; v_camp text; v_med text;
begin
  select * into f from public.lead_forms where id = p_form and active;
  if f.id is null or not public.is_public_vendor(f.org_id) then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if coalesce(p_trap, '') <> '' then return jsonb_build_object('ok', true); end if;   -- bots fill hidden fields: pretend success
  if char_length(trim(coalesce(p_name, ''))) not between 2 and 120 then return jsonb_build_object('ok', false, 'error', 'name'); end if;
  if trim(coalesce(p_phone, '')) !~ '^\+?[0-9][0-9\- ]{7,16}$' then return jsonb_build_object('ok', false, 'error', 'phone'); end if;
  if coalesce(p_email, '') <> '' and p_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return jsonb_build_object('ok', false, 'error', 'email'); end if;
  if p_visitor is not null and (select count(*) from public.lead_submissions where form_id = f.id and visitor_hash = p_visitor and created_at > now() - interval '1 hour') >= 5 then
    return jsonb_build_object('ok', false, 'error', 'limit');
  end if;
  v_src := nullif(left(lower(trim(coalesce(p_utm->>'source', ''))), 80), '');
  v_med := nullif(left(lower(trim(coalesce(p_utm->>'medium', ''))), 80), '');
  v_camp := nullif(left(trim(coalesce(p_utm->>'campaign', '')), 120), '');
  perform set_config('tunnel.internal', 'on', true);
  insert into public.contacts(org_id, kind, name, email, phone, notes, source, lead_stage, tags, created_by)
  values (f.org_id, 'lead', left(trim(p_name), 120), nullif(trim(coalesce(p_email, '')), ''), trim(p_phone),
          nullif(left(trim(coalesce(p_message, '')), 2000), ''), 'website', 'new',
          array_remove(array['form:' || f.slug, case when v_src is not null then 'utm:' || v_src end], null), null)
  returning id into c;
  insert into public.deals(org_id, contact_id, title, stage, created_by)
  values (f.org_id, c, left(coalesce(f.deal_title, f.title) || ' — ' || trim(p_name), 160), 'new', null) returning id into d;
  insert into public.lead_submissions(form_id, org_id, contact_id, deal_id, utm_source, utm_medium, utm_campaign, referrer, visitor_hash)
  values (f.id, f.org_id, c, d, v_src, v_med, v_camp, nullif(left(coalesce(p_referrer, ''), 300), ''), p_visitor);
  perform set_config('tunnel.internal', 'off', true);
  perform public.email_enqueue_org('business.new_lead', f.org_id, 'clients.view',
    jsonb_build_object('lead_name', left(trim(p_name), 120), 'form_title', f.title, 'source', coalesce(v_src, 'direct'),
                       'link', '/app/' || (select slug from public.organizations where id = f.org_id) || '/clients/' || c), 'lead:' || d);
  return jsonb_build_object('ok', true, 'thank_you', f.thank_you);
end; $$;

/** Conversions by source and campaign for a period, with cost per customer from recorded marketing expenses. */
create or replace function public.lead_conversions(p_org uuid, p_from date, p_to date)
returns table(source text, campaign text, leads bigint, won bigint, won_value bigint, rate numeric)
language sql stable security definer set search_path = public as $$
  select coalesce(s.utm_source, 'direct'), coalesce(s.utm_campaign, '—'), count(*),
         count(*) filter (where d.stage = 'won'), coalesce(sum(d.value) filter (where d.stage = 'won'), 0),
         round(100.0 * count(*) filter (where d.stage = 'won') / greatest(count(*), 1), 1)
  from public.lead_submissions s left join public.deals d on d.id = s.deal_id
  where s.org_id = p_org and public.has_org_permission(p_org, 'clients.view')
    and (s.created_at at time zone 'Asia/Jerusalem')::date between p_from and p_to
  group by 1, 2 order by 3 desc;
$$;

create or replace function public.marketing_cost_summary(p_org uuid, p_from date, p_to date)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when public.has_org_permission(p_org, 'finance.view') or public.has_org_permission(p_org, 'clients.view') then jsonb_build_object(
    'spend', (select coalesce(sum(amount), 0) from public.finance_entries where org_id = p_org and kind = 'expense'
               and category in ('marketing', 'advertising') and not coalesce(is_media, false) and entry_date between p_from and p_to),
    'won', (select count(*) from public.deals where org_id = p_org and stage = 'won' and (closed_at at time zone 'Asia/Jerusalem')::date between p_from and p_to),
    'leads', (select count(*) from public.lead_submissions where org_id = p_org and (created_at at time zone 'Asia/Jerusalem')::date between p_from and p_to)) end;
$$;

revoke execute on function public.lead_form_public(text, text), public.submit_lead_form(uuid, text, text, text, text, jsonb, text, text, text),
  public.lead_conversions(uuid, date, date), public.marketing_cost_summary(uuid, date, date) from public;
grant execute on function public.lead_form_public(text, text), public.submit_lead_form(uuid, text, text, text, text, jsonb, text, text, text) to anon, authenticated;
grant execute on function public.lead_conversions(uuid, date, date), public.marketing_cost_summary(uuid, date, date) to authenticated;
grant select, insert, update, delete on public.lead_forms to authenticated;
grant select on public.lead_submissions to authenticated;
