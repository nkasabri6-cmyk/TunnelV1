-- M43: Client center — sales pipeline, brands per client, activity log, contracts with online approval and renewals,
-- monthly service plans (retainers) with usage tracking, a private client portal per business, and monthly client reports.
-- Online contract approval is a simple electronic signature (typed name + consent, with the exact text's fingerprint);
-- it is not a qualified/certified signature — a provider can be connected later. The wording is for lawyer review.

-- ---------------------------------------------------------------------------
-- Brands per client
-- ---------------------------------------------------------------------------
create table public.client_brands (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  colors text[] not null default '{}' check (cardinality(colors) <= 8),
  voice text check (voice is null or char_length(voice) <= 1000),          -- tone of voice / do's and don'ts
  notes text check (notes is null or char_length(notes) <= 2000),
  created_at timestamptz not null default now(),
  unique (contact_id, name)
);
create or replace function public.client_brands_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if tg_op = 'UPDATE' then new.org_id := old.org_id; new.contact_id := old.contact_id; end if;
  if not exists (select 1 from public.contacts x where x.id = new.contact_id and x.org_id = new.org_id) then raise exception 'contact belongs to another workspace'; end if;
  foreach c in array new.colors loop
    if c !~ '^#[0-9A-Fa-f]{6}$' then raise exception 'invalid color'; end if;
  end loop;
  return new;
end; $$;
create trigger client_brands_guard before insert or update on public.client_brands for each row execute function public.client_brands_guard();
alter table public.client_brands enable row level security;
create policy cb_read on public.client_brands for select to authenticated using (public.has_org_permission(org_id, 'clients.view') or public.has_org_permission(org_id, 'projects.view'));
create policy cb_write on public.client_brands for all to authenticated
  using (public.has_org_permission(org_id, 'clients.manage')) with check (public.has_org_permission(org_id, 'clients.manage'));
grant select, insert, update, delete on public.client_brands to authenticated;

alter table public.projects add column if not exists brand_id uuid references public.client_brands(id) on delete set null;
alter table public.social_posts add column if not exists brand_id uuid references public.client_brands(id) on delete set null;

-- ---------------------------------------------------------------------------
-- Activity log (calls, meetings, notes)
-- ---------------------------------------------------------------------------
create table public.contact_activities (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  kind text not null default 'note' check (kind in ('note', 'call', 'meeting', 'email', 'whatsapp', 'system')),
  body text not null check (char_length(body) between 1 and 2000),
  happened_at timestamptz not null default now(),
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index contact_activities_idx on public.contact_activities(contact_id, happened_at desc);
create or replace function public.contact_activities_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.contacts x where x.id = new.contact_id and x.org_id = new.org_id) then raise exception 'contact belongs to another workspace'; end if;
  if new.kind = 'system' and coalesce(current_setting('tunnel.internal', true), '') <> 'on' then raise exception 'system entries are written by TUNNEL'; end if;
  return new;
end; $$;
create trigger contact_activities_guard before insert on public.contact_activities for each row execute function public.contact_activities_guard();
alter table public.contact_activities enable row level security;
create policy ca_read on public.contact_activities for select to authenticated using (public.has_org_permission(org_id, 'clients.view'));
create policy ca_insert on public.contact_activities for insert to authenticated
  with check (public.has_org_permission(org_id, 'clients.manage') and created_by = auth.uid() and kind <> 'system');
create policy ca_delete on public.contact_activities for delete to authenticated using (created_by = auth.uid() and kind <> 'system');
grant select, insert, delete on public.contact_activities to authenticated;

create or replace function public.log_client_event(p_org uuid, p_contact uuid, p_body text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_contact is null then return; end if;
  perform set_config('tunnel.internal', 'on', true);
  insert into public.contact_activities(org_id, contact_id, kind, body, created_by) values (p_org, p_contact, 'system', left(p_body, 2000), null);
  perform set_config('tunnel.internal', 'off', true);
end; $$;

-- ---------------------------------------------------------------------------
-- Sales pipeline
-- ---------------------------------------------------------------------------
create table public.deals (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  title text not null check (char_length(title) between 2 and 160),
  value int not null default 0 check (value >= 0),                     -- agorot before VAT
  stage text not null default 'new' check (stage in ('new', 'qualified', 'proposal', 'negotiation', 'won', 'lost')),
  probability int check (probability between 0 and 100),              -- null → by stage
  expected_close date,
  owner_id uuid references public.profiles(id) on delete set null,
  document_id uuid references public.biz_documents(id) on delete set null,
  lost_reason text check (lost_reason is null or char_length(lost_reason) <= 300),
  closed_at timestamptz,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index deals_org_idx on public.deals(org_id, stage);
create or replace function public.deal_default_probability(p_stage text)
returns int language sql immutable set search_path = '' as $$
  select case p_stage when 'new' then 10 when 'qualified' then 25 when 'proposal' then 50 when 'negotiation' then 75 when 'won' then 100 else 0 end;
$$;
create or replace function public.deals_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then new.org_id := old.org_id; end if;
  if not exists (select 1 from public.contacts x where x.id = new.contact_id and x.org_id = new.org_id) then raise exception 'contact belongs to another workspace'; end if;
  if new.document_id is not null and not exists (select 1 from public.biz_documents d where d.id = new.document_id and d.org_id = new.org_id) then raise exception 'document belongs to another workspace'; end if;
  if new.owner_id is not null and not exists (select 1 from public.memberships m where m.org_id = new.org_id and m.user_id = new.owner_id) then raise exception 'owner not a member'; end if;
  if new.stage in ('won', 'lost') and (tg_op = 'INSERT' or old.stage not in ('won', 'lost')) then new.closed_at := now(); end if;
  if new.stage not in ('won', 'lost') then new.closed_at := null; new.lost_reason := null; end if;
  new.updated_at := now();
  return new;
end; $$;
create trigger deals_guard before insert or update on public.deals for each row execute function public.deals_guard();
-- a won deal turns the lead into a client and is logged on the client's timeline
create or replace function public.deals_after()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.stage = 'won' and (tg_op = 'INSERT' or old.stage <> 'won') then
    update public.contacts set kind = 'client', lead_stage = 'won' where id = new.contact_id and kind = 'lead';
    perform public.log_client_event(new.org_id, new.contact_id, 'deal_won:' || new.title);
  elsif new.stage = 'lost' and (tg_op = 'INSERT' or old.stage <> 'lost') then
    update public.contacts set lead_stage = 'lost' where id = new.contact_id and kind = 'lead';
    perform public.log_client_event(new.org_id, new.contact_id, 'deal_lost:' || new.title);
  end if;
  return new;
end; $$;
create trigger deals_after after insert or update of stage on public.deals for each row execute function public.deals_after();
alter table public.deals enable row level security;
create policy deals_read on public.deals for select to authenticated using (public.has_org_permission(org_id, 'clients.view'));
create policy deals_write on public.deals for all to authenticated
  using (public.has_org_permission(org_id, 'clients.manage')) with check (public.has_org_permission(org_id, 'clients.manage'));
grant select, insert, update, delete on public.deals to authenticated;

-- ---------------------------------------------------------------------------
-- Contracts with online approval and renewals
-- ---------------------------------------------------------------------------
create table public.contracts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  brand_id uuid references public.client_brands(id) on delete set null,
  title text not null check (char_length(title) between 2 and 160),
  terms text not null check (char_length(terms) between 10 and 20000),
  starts_on date not null,
  ends_on date,
  monthly_fee int check (monthly_fee is null or monthly_fee >= 0),
  auto_renew boolean not null default false,
  renewal_notice_days int not null default 30 check (renewal_notice_days between 0 and 180),
  status text not null default 'draft' check (status in ('draft', 'sent', 'signed', 'declined', 'expired', 'cancelled')),
  sign_token_hash text unique,
  sign_expires_at timestamptz,
  terms_hash text,                         -- sha256 of the exact text that was sent (and signed)
  sent_at timestamptz,
  signed_at timestamptz,
  signed_name text check (signed_name is null or char_length(signed_name) <= 120),
  signed_meta jsonb,                       -- {via, ua_hash}
  renewed_from uuid references public.contracts(id) on delete set null,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_on is null or ends_on >= starts_on)
);
create index contracts_org_idx on public.contracts(org_id, status, ends_on);
create or replace function public.contracts_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare internal boolean := coalesce(current_setting('tunnel.internal', true), '') = 'on';
begin
  if not exists (select 1 from public.contacts x where x.id = new.contact_id and x.org_id = new.org_id) then raise exception 'contact belongs to another workspace'; end if;
  if new.brand_id is not null and not exists (select 1 from public.client_brands b where b.id = new.brand_id and b.contact_id = new.contact_id) then raise exception 'brand belongs to another client'; end if;
  if tg_op = 'INSERT' then
    if not internal then
      new.status := 'draft'; new.sign_token_hash := null; new.sign_expires_at := null; new.terms_hash := null;
      new.sent_at := null; new.signed_at := null; new.signed_name := null; new.signed_meta := null;
    end if;
  else
    new.org_id := old.org_id; new.contact_id := old.contact_id;
    if not internal then
      -- signing fields are written only by TUNNEL's functions
      new.sign_token_hash := old.sign_token_hash; new.sign_expires_at := old.sign_expires_at; new.terms_hash := old.terms_hash;
      new.sent_at := old.sent_at; new.signed_at := old.signed_at; new.signed_name := old.signed_name; new.signed_meta := old.signed_meta;
      if old.status in ('signed', 'declined', 'expired', 'cancelled') then
        if new.status = 'cancelled' and old.status = 'signed' then
          new.terms := old.terms; new.starts_on := old.starts_on; new.ends_on := old.ends_on; new.monthly_fee := old.monthly_fee; new.title := old.title;
        elsif row(new.title, new.terms, new.starts_on, new.ends_on, new.monthly_fee, new.status) is distinct from row(old.title, old.terms, old.starts_on, old.ends_on, old.monthly_fee, old.status) then
          raise exception 'contract is locked';
        end if;
      elsif old.status = 'sent' and new.terms is distinct from old.terms then
        -- editing the text after sending invalidates the link
        new.status := 'draft'; new.sign_token_hash := null; new.sign_expires_at := null; new.terms_hash := null; new.sent_at := null;
      elsif new.status not in ('draft', 'sent', 'cancelled') and new.status <> old.status then
        raise exception 'status is set by TUNNEL';
      end if;
    end if;
  end if;
  new.updated_at := now();
  return new;
end; $$;
create trigger contracts_guard before insert or update on public.contracts for each row execute function public.contracts_guard();
alter table public.contracts enable row level security;
create policy contracts_read on public.contracts for select to authenticated using (public.has_org_permission(org_id, 'clients.view'));
create policy contracts_insert on public.contracts for insert to authenticated with check (public.has_org_permission(org_id, 'clients.manage'));
create policy contracts_update on public.contracts for update to authenticated
  using (public.has_org_permission(org_id, 'clients.manage')) with check (public.has_org_permission(org_id, 'clients.manage'));
create policy contracts_delete on public.contracts for delete to authenticated using (public.has_org_permission(org_id, 'clients.manage') and status = 'draft');
grant select, insert, update, delete on public.contracts to authenticated;

create or replace function public.token_hash(p text)
returns text language sql immutable set search_path = '' as $$ select encode(sha256(convert_to(coalesce(p, ''), 'UTF8')), 'hex'); $$;

/** Create a signing link (valid 30 days). Returns the raw token once; only its hash is kept. */
create or replace function public.contract_send(p_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare c public.contracts; v_token text;
begin
  select * into c from public.contracts where id = p_id for update;
  if c.id is null or not public.has_org_permission(c.org_id, 'clients.manage') then raise exception 'forbidden'; end if;
  if c.status not in ('draft', 'sent') then raise exception 'contract is locked'; end if;
  v_token := 'ct_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  perform set_config('tunnel.internal', 'on', true);
  update public.contracts set status = 'sent', sign_token_hash = public.token_hash(v_token), sign_expires_at = now() + interval '30 days',
    terms_hash = public.token_hash(c.terms), sent_at = now() where id = p_id;
  perform set_config('tunnel.internal', 'off', true);
  perform public.log_client_event(c.org_id, c.contact_id, 'contract_sent:' || c.title);
  return v_token;
end; $$;

create or replace function public.contract_public_get(p_token text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('title', c.title, 'terms', c.terms, 'starts_on', c.starts_on, 'ends_on', c.ends_on, 'monthly_fee', c.monthly_fee,
           'auto_renew', c.auto_renew, 'status', c.status, 'signed_name', c.signed_name, 'signed_at', c.signed_at, 'terms_hash', c.terms_hash,
           'business', g.name, 'logo', g.logo_url, 'client', x.name, 'company', x.company, 'brand', b.name)
  from public.contracts c join public.organizations g on g.id = c.org_id join public.contacts x on x.id = c.contact_id
  left join public.client_brands b on b.id = c.brand_id
  where c.sign_token_hash = public.token_hash(p_token) and (c.sign_expires_at > now() or c.status = 'signed');
$$;

create or replace function public.contract_sign_core(c public.contracts, p_name text, p_agree boolean, p_decision text, p_ua text, p_via text)
returns text language plpgsql security definer set search_path = public as $$
begin
  if c.status <> 'sent' or c.sign_expires_at <= now() then raise exception 'not open for signing'; end if;
  if c.terms_hash is distinct from public.token_hash(c.terms) then raise exception 'text changed'; end if;
  if p_decision not in ('sign', 'decline') then raise exception 'bad decision'; end if;
  if char_length(trim(coalesce(p_name, ''))) < 2 then raise exception 'name required'; end if;
  if p_decision = 'sign' and not coalesce(p_agree, false) then raise exception 'consent required'; end if;
  perform set_config('tunnel.internal', 'on', true);
  update public.contracts set status = case when p_decision = 'sign' then 'signed' else 'declined' end,
    signed_at = case when p_decision = 'sign' then now() end, signed_name = left(trim(p_name), 120),
    signed_meta = jsonb_build_object('via', p_via, 'ua_hash', public.token_hash(left(coalesce(p_ua, ''), 400)), 'terms_hash', c.terms_hash)
  where id = c.id;
  perform set_config('tunnel.internal', 'off', true);
  perform public.log_client_event(c.org_id, c.contact_id, (case when p_decision = 'sign' then 'contract_signed:' else 'contract_declined:' end) || c.title || ' — ' || left(trim(p_name), 120));
  return case when p_decision = 'sign' then 'signed' else 'declined' end;
end; $$;

create or replace function public.contract_public_sign(p_token text, p_name text, p_agree boolean, p_decision text default 'sign', p_ua text default null)
returns text language plpgsql security definer set search_path = public as $$
declare c public.contracts;
begin
  select * into c from public.contracts where sign_token_hash = public.token_hash(p_token) for update;
  if c.id is null then raise exception 'invalid link'; end if;
  return public.contract_sign_core(c, p_name, p_agree, p_decision, p_ua, 'link');
end; $$;

/** Copy a contract into a new draft for the next period (same length, or a year when open-ended). */
create or replace function public.contract_renew(p_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare c public.contracts; v_id uuid; v_len int; v_start date;
begin
  select * into c from public.contracts where id = p_id;
  if c.id is null or not public.has_org_permission(c.org_id, 'clients.manage') then raise exception 'forbidden'; end if;
  if c.status not in ('signed', 'expired') then raise exception 'only signed contracts renew'; end if;
  if exists (select 1 from public.contracts r where r.renewed_from = c.id and r.status <> 'cancelled') then raise exception 'already renewed'; end if;
  v_start := coalesce(c.ends_on + 1, (now() at time zone 'Asia/Jerusalem')::date);
  v_len := coalesce(c.ends_on - c.starts_on, 364);
  insert into public.contracts(org_id, contact_id, brand_id, title, terms, starts_on, ends_on, monthly_fee, auto_renew, renewal_notice_days, renewed_from, created_by)
  values (c.org_id, c.contact_id, c.brand_id, c.title, c.terms, v_start, v_start + v_len, c.monthly_fee, c.auto_renew, c.renewal_notice_days, c.id, auth.uid())
  returning id into v_id;
  return v_id;
end; $$;

/** Signed contracts that end within their notice period (or already ended) — the renewals list. */
create or replace function public.contracts_to_renew(p_org uuid)
returns table(id uuid, title text, contact_id uuid, client text, ends_on date, days_left int, monthly_fee int, auto_renew boolean, renewed boolean)
language sql stable security definer set search_path = public as $$
  select c.id, c.title, c.contact_id, x.name, c.ends_on, c.ends_on - (now() at time zone 'Asia/Jerusalem')::date, c.monthly_fee, c.auto_renew,
         exists (select 1 from public.contracts r where r.renewed_from = c.id and r.status <> 'cancelled')
  from public.contracts c join public.contacts x on x.id = c.contact_id
  where c.org_id = p_org and c.status = 'signed' and c.ends_on is not null
    and c.ends_on - (now() at time zone 'Asia/Jerusalem')::date <= c.renewal_notice_days
    and public.has_org_permission(p_org, 'clients.view')
  order by c.ends_on;
$$;

-- ---------------------------------------------------------------------------
-- Monthly service plans (retainers) and usage
-- ---------------------------------------------------------------------------
create table public.service_plans (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  brand_id uuid references public.client_brands(id) on delete set null,
  contract_id uuid references public.contracts(id) on delete set null,
  title text not null check (char_length(title) between 2 and 120),
  monthly_fee int not null default 0 check (monthly_fee >= 0),       -- agorot before VAT
  items jsonb not null default '[]' check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 20),  -- [{key,label,qty}]
  starts_on date not null,
  ends_on date,
  active boolean not null default true,
  recurring_id uuid references public.recurring_items(id) on delete set null,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  check (ends_on is null or ends_on >= starts_on)
);
create or replace function public.service_plans_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare it jsonb; keys text[] := '{}';
begin
  if tg_op = 'UPDATE' then new.org_id := old.org_id; new.contact_id := old.contact_id; end if;
  if not exists (select 1 from public.contacts x where x.id = new.contact_id and x.org_id = new.org_id) then raise exception 'contact belongs to another workspace'; end if;
  if new.brand_id is not null and not exists (select 1 from public.client_brands b where b.id = new.brand_id and b.contact_id = new.contact_id) then raise exception 'brand belongs to another client'; end if;
  if new.contract_id is not null and not exists (select 1 from public.contracts c where c.id = new.contract_id and c.contact_id = new.contact_id) then raise exception 'contract belongs to another client'; end if;
  if new.recurring_id is not null and not exists (select 1 from public.recurring_items r where r.id = new.recurring_id and r.org_id = new.org_id) then raise exception 'recurring item belongs to another workspace'; end if;
  for it in select * from jsonb_array_elements(new.items) loop
    if coalesce(it->>'key', '') !~ '^[a-z0-9_]{1,30}$' or char_length(coalesce(it->>'label', '')) not between 1 and 80
       or jsonb_typeof(it->'qty') <> 'number' or (it->>'qty')::numeric <= 0 or (it->>'key') = any(keys) then
      raise exception 'invalid plan item';
    end if;
    keys := keys || (it->>'key');
  end loop;
  return new;
end; $$;
create trigger service_plans_guard before insert or update on public.service_plans for each row execute function public.service_plans_guard();
alter table public.service_plans enable row level security;
create policy sp_read on public.service_plans for select to authenticated using (public.has_org_permission(org_id, 'clients.view') or public.has_org_permission(org_id, 'projects.view'));
create policy sp_write on public.service_plans for all to authenticated
  using (public.has_org_permission(org_id, 'clients.manage')) with check (public.has_org_permission(org_id, 'clients.manage'));
grant select, insert, update, delete on public.service_plans to authenticated;

create table public.plan_usage (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  plan_id uuid not null references public.service_plans(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  item_key text not null,
  qty numeric(8,2) not null default 1 check (qty > 0),
  status text not null default 'done' check (status in ('pending', 'done', 'approved')),   -- pending = waiting for the client
  note text check (note is null or char_length(note) <= 300),
  project_id uuid references public.projects(id) on delete set null,
  approved_by_name text,
  approved_at timestamptz,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index plan_usage_idx on public.plan_usage(plan_id, month);
create or replace function public.plan_usage_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare p public.service_plans;
begin
  select * into p from public.service_plans where id = new.plan_id;
  if p.id is null or p.org_id <> new.org_id then raise exception 'plan belongs to another workspace'; end if;
  if not exists (select 1 from jsonb_array_elements(p.items) i where i->>'key' = new.item_key) then raise exception 'unknown plan item'; end if;
  if tg_op = 'INSERT' and coalesce(current_setting('tunnel.internal', true), '') <> 'on' then new.approved_by_name := null; new.approved_at := null; end if;
  if tg_op = 'UPDATE' then
    new.plan_id := old.plan_id; new.org_id := old.org_id;
    if coalesce(current_setting('tunnel.internal', true), '') <> 'on' then new.approved_by_name := old.approved_by_name; new.approved_at := old.approved_at; end if;
    if old.status = 'approved' and new.status <> 'approved' and coalesce(current_setting('tunnel.internal', true), '') <> 'on' then raise exception 'approved by the client'; end if;
  end if;
  if new.status = 'approved' and new.approved_at is null and coalesce(current_setting('tunnel.internal', true), '') <> 'on' then
    raise exception 'only the client approves';
  end if;
  return new;
end; $$;
create trigger plan_usage_guard before insert or update on public.plan_usage for each row execute function public.plan_usage_guard();
alter table public.plan_usage enable row level security;
create policy pu_read on public.plan_usage for select to authenticated using (public.has_org_permission(org_id, 'clients.view') or public.has_org_permission(org_id, 'projects.view'));
create policy pu_insert on public.plan_usage for insert to authenticated
  with check ((public.has_org_permission(org_id, 'clients.manage') or public.has_org_permission(org_id, 'projects.manage')) and created_by = auth.uid());
create policy pu_update on public.plan_usage for update to authenticated
  using (public.has_org_permission(org_id, 'clients.manage') or public.has_org_permission(org_id, 'projects.manage'))
  with check (public.has_org_permission(org_id, 'clients.manage') or public.has_org_permission(org_id, 'projects.manage'));
create policy pu_delete on public.plan_usage for delete to authenticated
  using ((public.has_org_permission(org_id, 'clients.manage') or public.has_org_permission(org_id, 'projects.manage')) and status <> 'approved');
grant select, insert, update, delete on public.plan_usage to authenticated;

/** Usage of each plan item in a month: included, done, approved by the client, waiting, remaining, over the plan. */
create or replace function public.plan_usage_summary(p_plan uuid, p_month date)
returns table(item_key text, label text, included numeric, done numeric, approved numeric, pending numeric, remaining numeric, overage numeric)
language sql stable security definer set search_path = public as $$
  with p as (select * from public.service_plans where id = p_plan
             and (public.has_org_permission(org_id, 'clients.view') or public.has_org_permission(org_id, 'projects.view')
                  or coalesce(current_setting('tunnel.portal_contact', true), '') = contact_id::text)),
  i as (select x->>'key' k, x->>'label' l, (x->>'qty')::numeric q, ord from p, jsonb_array_elements(p.items) with ordinality as t(x, ord)),
  u as (select item_key, sum(qty) filter (where status = 'done') d, sum(qty) filter (where status = 'approved') a, sum(qty) filter (where status = 'pending') w
        from public.plan_usage where plan_id = p_plan and month = date_trunc('month', p_month)::date group by item_key)
  select i.k, i.l, i.q, coalesce(u.d, 0), coalesce(u.a, 0), coalesce(u.w, 0),
         greatest(i.q - coalesce(u.d, 0) - coalesce(u.a, 0) - coalesce(u.w, 0), 0),
         greatest(coalesce(u.d, 0) + coalesce(u.a, 0) + coalesce(u.w, 0) - i.q, 0)
  from i left join u on u.item_key = i.k order by i.ord;
$$;

-- ---------------------------------------------------------------------------
-- Client portal: one private link per client, per business (no TUNNEL account needed)
-- ---------------------------------------------------------------------------
create table public.portal_links (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null default now() + interval '180 days',
  revoked_at timestamptz,
  last_seen_at timestamptz,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.portal_links enable row level security;
create policy pl_read on public.portal_links for select to authenticated using (public.has_org_permission(org_id, 'clients.view'));
grant select on public.portal_links to authenticated;

create or replace function public.portal_create_link(p_contact uuid)
returns text language plpgsql security definer set search_path = public as $$
declare c public.contacts; v_token text;
begin
  select * into c from public.contacts where id = p_contact;
  if c.id is null or not public.has_org_permission(c.org_id, 'clients.manage') then raise exception 'forbidden'; end if;
  if c.kind not in ('client', 'lead') then raise exception 'clients only'; end if;
  -- one live link per client: a new link replaces the old one
  update public.portal_links set revoked_at = now() where contact_id = p_contact and revoked_at is null;
  v_token := 'pt_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into public.portal_links(org_id, contact_id, token_hash) values (c.org_id, c.id, public.token_hash(v_token));
  perform public.log_client_event(c.org_id, c.id, 'portal_link_created');
  return v_token;
end; $$;

create or replace function public.portal_revoke(p_contact uuid)
returns void language plpgsql security definer set search_path = public as $$
declare c public.contacts;
begin
  select * into c from public.contacts where id = p_contact;
  if c.id is null or not public.has_org_permission(c.org_id, 'clients.manage') then raise exception 'forbidden'; end if;
  update public.portal_links set revoked_at = now() where contact_id = p_contact and revoked_at is null;
end; $$;

create or replace function public.portal_resolve(p_token text)
returns public.portal_links language plpgsql security definer set search_path = public as $$
declare l public.portal_links;
begin
  select * into l from public.portal_links where token_hash = public.token_hash(p_token) and revoked_at is null and expires_at > now();
  if l.id is null then raise exception 'invalid link'; end if;
  return l;
end; $$;

/** Monthly client report (staff: clients.view; portal: the client's own link). */
create or replace function public.client_report(p_contact uuid, p_month date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c public.contacts; m0 date := date_trunc('month', p_month)::date; m1 date := (date_trunc('month', p_month) + interval '1 month')::date; r jsonb;
begin
  select * into c from public.contacts where id = p_contact;
  if c.id is null or not (public.has_org_permission(c.org_id, 'clients.view') or coalesce(current_setting('tunnel.portal_contact', true), '') = c.id::text) then
    raise exception 'forbidden';
  end if;
  select jsonb_build_object(
    'month', m0, 'client', c.name, 'company', c.company,
    'business', (select jsonb_build_object('name', g.name, 'logo', g.logo_url) from public.organizations g where g.id = c.org_id),
    'plans', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'title', p.title,
                'items', (select coalesce(jsonb_agg(to_jsonb(s)), '[]') from public.plan_usage_summary(p.id, m0) s)))
              from public.service_plans p where p.contact_id = c.id and p.starts_on < m1 and (p.ends_on is null or p.ends_on >= m0)), '[]'),
    'work', coalesce((select jsonb_agg(jsonb_build_object('date', u.created_at, 'item', u.item_key, 'qty', u.qty, 'status', u.status, 'note', u.note) order by u.created_at)
              from public.plan_usage u join public.service_plans p on p.id = u.plan_id where p.contact_id = c.id and u.month = m0), '[]'),
    'projects', coalesce((select jsonb_agg(jsonb_build_object('title', pr.title, 'status', pr.status, 'due', pr.due_date,
                  'tasks_done', (select count(*) from public.tasks t where t.project_id = pr.id and t.status = 'done' and t.updated_at >= m0 and t.updated_at < m1),
                  'tasks_open', (select count(*) from public.tasks t where t.project_id = pr.id and t.status <> 'done')))
              from public.projects pr where pr.client_id = c.id and pr.status <> 'cancelled' and (pr.status <> 'done' or pr.updated_at >= m0)), '[]'),
    'social', jsonb_build_object(
        'published', (select count(*) from public.social_posts s where s.client_id = c.id and s.status = 'published' and s.scheduled_at >= m0 and s.scheduled_at < m1),
        'posts', coalesce((select jsonb_agg(jsonb_build_object('title', s.title, 'at', s.scheduled_at, 'networks', s.networks) order by s.scheduled_at)
                  from public.social_posts s where s.client_id = c.id and s.status = 'published' and s.scheduled_at >= m0 and s.scheduled_at < m1), '[]'),
        'reach', (select coalesce(sum(x.reach), 0) from public.social_posts s join lateral (
                    select distinct on (network) reach from public.social_metrics mm where mm.post_id = s.id order by network, recorded_at desc) x on true
                  where s.client_id = c.id and s.status = 'published' and s.scheduled_at >= m0 and s.scheduled_at < m1),
        'source', 'manual'),
    'money', jsonb_build_object(
        'invoiced', (select coalesce(sum(total), 0) from public.biz_documents d where d.client_id = c.id and d.kind = 'invoice_record' and d.status not in ('draft', 'cancelled') and d.issue_date >= m0 and d.issue_date < m1),
        'paid', (select coalesce(sum(p.amount), 0) from public.doc_payments p join public.biz_documents d on d.id = p.document_id where d.client_id = c.id and p.paid_on >= m0 and p.paid_on < m1),
        'open', (select coalesce(sum(d.total - coalesce((select sum(amount) from public.doc_payments x where x.document_id = d.id), 0)), 0)
                 from public.biz_documents d where d.client_id = c.id and d.kind = 'invoice_record' and d.status in ('sent', 'accepted')),
        'media', (select coalesce(sum(amount), 0) from public.finance_entries f where f.contact_id = c.id and f.is_media and f.kind = 'income' and f.entry_date >= m0 and f.entry_date < m1))
  ) into r;
  return r;
end; $$;

/** Everything the client sees in the portal. */
create or replace function public.portal_get(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare l public.portal_links; c public.contacts; m0 date := date_trunc('month', (now() at time zone 'Asia/Jerusalem'))::date; r jsonb;
begin
  l := public.portal_resolve(p_token);
  update public.portal_links set last_seen_at = now() where id = l.id;
  select * into c from public.contacts where id = l.contact_id;
  perform set_config('tunnel.portal_contact', c.id::text, true);
  r := jsonb_build_object(
    'business', (select jsonb_build_object('name', g.name, 'logo', g.logo_url, 'slug', g.slug) from public.organizations g where g.id = c.org_id),
    'client', jsonb_build_object('name', c.name, 'company', c.company),
    'brands', coalesce((select jsonb_agg(jsonb_build_object('name', b.name, 'colors', b.colors) order by b.name) from public.client_brands b where b.contact_id = c.id), '[]'),
    'quotes', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'number', d.number, 'status', d.status, 'issue_date', d.issue_date, 'valid_until', d.valid_until,
                 'items', d.items, 'subtotal', d.subtotal, 'vat', d.vat, 'total', d.total, 'notes', d.notes) order by d.issue_date desc)
               from public.biz_documents d where d.client_id = c.id and d.kind = 'quote' and d.status in ('sent', 'accepted', 'rejected')), '[]'),
    'invoices', coalesce((select jsonb_agg(jsonb_build_object('number', d.number, 'issue_date', d.issue_date, 'due_date', d.due_date, 'total', d.total,
                 'paid', coalesce((select sum(amount) from public.doc_payments x where x.document_id = d.id), 0), 'status', d.status) order by d.issue_date desc)
               from public.biz_documents d where d.client_id = c.id and d.kind = 'invoice_record' and d.status in ('sent', 'accepted', 'paid')), '[]'),
    'contracts', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'title', k.title, 'status', k.status, 'starts_on', k.starts_on, 'ends_on', k.ends_on,
                 'monthly_fee', k.monthly_fee, 'terms', case when k.status = 'sent' and k.sign_expires_at > now() then k.terms end,
                 'signed_name', k.signed_name, 'signed_at', k.signed_at) order by k.starts_on desc)
               from public.contracts k where k.contact_id = c.id and k.status in ('sent', 'signed')), '[]'),
    'plans', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'title', p.title,
                 'items', (select coalesce(jsonb_agg(to_jsonb(s)), '[]') from public.plan_usage_summary(p.id, m0) s),
                 'waiting', (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'item', u.item_key, 'qty', u.qty, 'note', u.note) order by u.created_at), '[]')
                             from public.plan_usage u where u.plan_id = p.id and u.status = 'done' and u.month = m0)))
               from public.service_plans p where p.contact_id = c.id and p.active), '[]'),
    'month', m0
  );
  perform set_config('tunnel.portal_contact', '', true);
  return r;
end; $$;

create or replace function public.portal_report(p_token text, p_month date)
returns jsonb language plpgsql security definer set search_path = public as $$
declare l public.portal_links; r jsonb;
begin
  l := public.portal_resolve(p_token);
  perform set_config('tunnel.portal_contact', l.contact_id::text, true);
  r := public.client_report(l.contact_id, p_month);
  perform set_config('tunnel.portal_contact', '', true);
  return r;
end; $$;

create or replace function public.portal_quote_decide(p_token text, p_doc uuid, p_decision text, p_name text)
returns text language plpgsql security definer set search_path = public as $$
declare l public.portal_links; d public.biz_documents;
begin
  l := public.portal_resolve(p_token);
  select * into d from public.biz_documents where id = p_doc and client_id = l.contact_id and kind = 'quote' for update;
  if d.id is null then raise exception 'not found'; end if;
  if d.status <> 'sent' then raise exception 'already decided'; end if;
  if d.valid_until is not null and d.valid_until < (now() at time zone 'Asia/Jerusalem')::date then raise exception 'quote expired'; end if;
  if p_decision not in ('accepted', 'rejected') then raise exception 'bad decision'; end if;
  if char_length(trim(coalesce(p_name, ''))) < 2 then raise exception 'name required'; end if;
  update public.biz_documents set status = p_decision::public.doc_status where id = d.id;
  perform public.log_client_event(d.org_id, l.contact_id, 'quote_' || p_decision || ':' || d.number || ' — ' || left(trim(p_name), 120));
  perform public.email_enqueue_org('business.new_inquiry', d.org_id, 'orders.manage',
    jsonb_build_object('org_name', (select name from public.organizations where id = d.org_id), 'summary', 'Quote #' || d.number || ' ' || p_decision),
    'portal.quote:' || d.id || ':' || p_decision);
  return p_decision;
end; $$;

create or replace function public.portal_contract_sign(p_token text, p_contract uuid, p_name text, p_agree boolean, p_decision text default 'sign', p_ua text default null)
returns text language plpgsql security definer set search_path = public as $$
declare l public.portal_links; c public.contracts;
begin
  l := public.portal_resolve(p_token);
  select * into c from public.contracts where id = p_contract and contact_id = l.contact_id for update;
  if c.id is null then raise exception 'not found'; end if;
  return public.contract_sign_core(c, p_name, p_agree, p_decision, p_ua, 'portal');
end; $$;

create or replace function public.portal_usage_approve(p_token text, p_usage uuid, p_name text)
returns text language plpgsql security definer set search_path = public as $$
declare l public.portal_links; u public.plan_usage;
begin
  l := public.portal_resolve(p_token);
  select u2.* into u from public.plan_usage u2 join public.service_plans p on p.id = u2.plan_id where u2.id = p_usage and p.contact_id = l.contact_id for update;
  if u.id is null then raise exception 'not found'; end if;
  if u.status <> 'done' then raise exception 'not waiting for approval'; end if;
  if char_length(trim(coalesce(p_name, ''))) < 2 then raise exception 'name required'; end if;
  perform set_config('tunnel.internal', 'on', true);
  update public.plan_usage set status = 'approved', approved_by_name = left(trim(p_name), 120), approved_at = now() where id = u.id;
  perform set_config('tunnel.internal', 'off', true);
  return 'approved';
end; $$;

-- grants
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('client_brands_guard','contact_activities_guard','log_client_event','deal_default_probability','deals_guard','deals_after',
      'contracts_guard','token_hash','contract_send','contract_public_get','contract_sign_core','contract_public_sign','contract_renew','contracts_to_renew',
      'service_plans_guard','plan_usage_guard','plan_usage_summary','portal_create_link','portal_revoke','portal_resolve','client_report','portal_get',
      'portal_report','portal_quote_decide','portal_contract_sign','portal_usage_approve')
  loop execute format('revoke execute on function %s from public, anon, authenticated', f); end loop;
end $$;
grant execute on function public.deal_default_probability(text) to authenticated;
grant execute on function public.contract_send(uuid) to authenticated;
grant execute on function public.contract_renew(uuid) to authenticated;
grant execute on function public.contracts_to_renew(uuid) to authenticated;
grant execute on function public.plan_usage_summary(uuid, date) to authenticated;
grant execute on function public.portal_create_link(uuid) to authenticated;
grant execute on function public.portal_revoke(uuid) to authenticated;
grant execute on function public.client_report(uuid, date) to authenticated;
-- public links (the token is the key): anon and signed-in visitors
grant execute on function public.contract_public_get(text) to anon, authenticated;
grant execute on function public.contract_public_sign(text, text, boolean, text, text) to anon, authenticated;
grant execute on function public.portal_get(text) to anon, authenticated;
grant execute on function public.portal_report(text, date) to anon, authenticated;
grant execute on function public.portal_quote_decide(text, uuid, text, text) to anon, authenticated;
grant execute on function public.portal_contract_sign(text, uuid, text, boolean, text, text) to anon, authenticated;
grant execute on function public.portal_usage_approve(text, uuid, text) to anon, authenticated;
