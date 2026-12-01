-- TUNNEL Business OS (sections 12–14): clients & suppliers, projects, tasks, time, business documents,
-- income & expenses, profitability. Works for every workspace, with or without marketplace activity.

-- ---------------------------------------------------------------------------
-- Contacts: clients, leads, suppliers, subcontractors (the business's own CRM)
-- ---------------------------------------------------------------------------
create type public.contact_kind as enum ('client', 'lead', 'supplier', 'subcontractor');
create type public.lead_stage as enum ('new', 'contacted', 'proposal', 'won', 'lost');

create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  kind public.contact_kind not null default 'client',
  name text not null check (char_length(name) between 1 and 160),
  company text check (company is null or char_length(company) <= 160),
  email citext, phone text, tax_id text, address text,
  notes text check (notes is null or char_length(notes) <= 8000),
  tags text[] not null default '{}',
  source text not null default 'direct' check (source in ('direct', 'marketplace', 'referral', 'social', 'website', 'other')),
  lead_stage public.lead_stage,
  linked_org_id uuid references public.organizations(id) on delete set null, -- the client's own TUNNEL workspace, if any
  owner_id uuid references public.profiles(id),
  archived boolean not null default false,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index contacts_org_idx on public.contacts(org_id, kind, archived);
create trigger contacts_touch before update on public.contacts for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Projects, members, tasks, time
-- ---------------------------------------------------------------------------
create type public.project_status as enum ('planning', 'active', 'on_hold', 'done', 'cancelled');
create type public.task_status as enum ('todo', 'in_progress', 'review', 'done');
create type public.task_priority as enum ('low', 'normal', 'high', 'urgent');

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  client_id uuid references public.contacts(id) on delete set null,
  order_id uuid references public.orders(id) on delete set null,
  title text not null check (char_length(title) between 2 and 160),
  description text check (description is null or char_length(description) <= 8000),
  status public.project_status not null default 'active',
  start_date date, due_date date,
  budget int check (budget is null or budget >= 0),          -- agorot, before VAT
  manager_id uuid references public.profiles(id),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index projects_org_idx on public.projects(org_id, status);
create trigger projects_touch before update on public.projects for each row execute function public.touch_updated_at();

create table public.project_members (
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (project_id, user_id)
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  project_id uuid references public.projects(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  description text check (description is null or char_length(description) <= 8000),
  status public.task_status not null default 'todo',
  priority public.task_priority not null default 'normal',
  assignee_id uuid references public.profiles(id) on delete set null,
  due_date date,
  sort int not null default 0,
  completed_at timestamptz,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index tasks_org_idx on public.tasks(org_id, status);
create index tasks_assignee_idx on public.tasks(assignee_id, status);
create index tasks_project_idx on public.tasks(project_id);
create or replace function public.tasks_before_write()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if new.status = 'done' and (tg_op = 'INSERT' or old.status is distinct from 'done') then new.completed_at := now(); end if;
  if new.status <> 'done' then new.completed_at := null; end if;
  if new.project_id is not null and not exists (select 1 from public.projects p where p.id = new.project_id and p.org_id = new.org_id) then
    raise exception 'project belongs to another workspace';
  end if;
  if new.assignee_id is not null and not exists (select 1 from public.memberships m where m.org_id = new.org_id and m.user_id = new.assignee_id) then
    raise exception 'assignee is not a member';
  end if;
  return new;
end; $$;
create trigger tasks_guard before insert or update on public.tasks for each row execute function public.tasks_before_write();

create table public.time_entries (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  project_id uuid references public.projects(id) on delete set null,
  task_id uuid references public.tasks(id) on delete set null,
  work_date date not null default current_date,
  minutes int not null check (minutes between 1 and 1440),
  note text check (note is null or char_length(note) <= 500),
  created_at timestamptz not null default now()
);
create index time_entries_org_idx on public.time_entries(org_id, work_date desc);

-- ---------------------------------------------------------------------------
-- Business documents: quotes to the business's own clients, work orders, invoice records
-- (Legal tax invoices are issued by a certified invoicing system; we store the reference.)
-- ---------------------------------------------------------------------------
create type public.doc_kind as enum ('quote', 'work_order', 'invoice_record');
create type public.doc_status as enum ('draft', 'sent', 'accepted', 'rejected', 'paid', 'cancelled');

create table public.doc_counters (
  org_id uuid not null references public.organizations(id) on delete cascade,
  kind public.doc_kind not null,
  last_number int not null default 0,
  primary key (org_id, kind)
);

create table public.biz_documents (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  kind public.doc_kind not null,
  number int not null,
  client_id uuid references public.contacts(id) on delete set null,
  project_id uuid references public.projects(id) on delete set null,
  status public.doc_status not null default 'draft',
  issue_date date not null default current_date,
  valid_until date,
  items jsonb not null default '[]' check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) <= 100),
  discount int not null default 0 check (discount >= 0),
  vat_exempt boolean not null default false,
  subtotal int not null default 0,
  vat int not null default 0,
  total int not null default 0,
  notes text check (notes is null or char_length(notes) <= 4000),
  external_ref text check (external_ref is null or char_length(external_ref) <= 80), -- e.g. invoice no. + allocation no.
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, kind, number)
);

-- Totals are always computed in the database from the item lines.
create or replace function public.biz_documents_before_write()
returns trigger language plpgsql security definer set search_path = public as $$
declare it jsonb; sub numeric := 0;
begin
  if tg_op = 'INSERT' then
    insert into public.doc_counters(org_id, kind, last_number) values (new.org_id, new.kind, 1)
    on conflict (org_id, kind) do update set last_number = public.doc_counters.last_number + 1
    returning last_number into new.number;
  else
    new.number := old.number; new.kind := old.kind; new.org_id := old.org_id;
  end if;
  for it in select * from jsonb_array_elements(new.items) loop
    if coalesce(it->>'description', '') = '' or jsonb_typeof(it->'qty') is distinct from 'number'
       or jsonb_typeof(it->'unit_price') is distinct from 'number' or (it->>'qty')::numeric <= 0 or (it->>'unit_price')::numeric < 0 then
      raise exception 'invalid document line';
    end if;
    sub := sub + (it->>'qty')::numeric * (it->>'unit_price')::numeric;
  end loop;
  new.subtotal := greatest(round(sub) - new.discount, 0);
  new.vat := case when new.vat_exempt then 0 else round(new.subtotal * 0.18) end;
  new.total := new.subtotal + new.vat;
  new.updated_at := now();
  if new.client_id is not null and not exists (select 1 from public.contacts c where c.id = new.client_id and c.org_id = new.org_id) then
    raise exception 'client belongs to another workspace';
  end if;
  return new;
end; $$;
create trigger biz_documents_guard before insert or update on public.biz_documents for each row execute function public.biz_documents_before_write();

-- ---------------------------------------------------------------------------
-- Income & expenses
-- ---------------------------------------------------------------------------
create type public.entry_kind as enum ('income', 'expense');

create table public.finance_entries (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  kind public.entry_kind not null,
  amount int not null check (amount >= 0),          -- agorot before VAT
  vat int not null default 0 check (vat >= 0),
  entry_date date not null default current_date,
  category text not null default 'general' check (category ~ '^[a-z_]{2,30}$'),
  description text check (description is null or char_length(description) <= 500),
  contact_id uuid references public.contacts(id) on delete set null,
  project_id uuid references public.projects(id) on delete set null,
  document_id uuid references public.biz_documents(id) on delete set null,
  order_id uuid references public.orders(id) on delete set null,
  source text not null default 'manual' check (source in ('manual', 'marketplace')),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create index finance_entries_org_idx on public.finance_entries(org_id, entry_date desc);
create unique index finance_marketplace_once on public.finance_entries(order_id, kind, category) where source = 'marketplace';

-- Completed marketplace orders post automatically: income for the vendor (+ TUNNEL commission as expense)
-- and an expense for the buyer. Off-marketplace work is entered by the business itself.
create or replace function public.orders_post_finance()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'completed' and old.status is distinct from 'completed' then
    insert into public.finance_entries(org_id, kind, amount, vat, entry_date, category, description, order_id, source)
    values (new.vendor_org_id, 'income', new.subtotal + new.shipping, new.vat, current_date, 'sales', 'TUNNEL ' || new.number, new.id, 'marketplace'),
           (new.vendor_org_id, 'expense', new.commission, round(new.commission * 0.18), current_date, 'platform_fees', 'TUNNEL commission ' || new.number, new.id, 'marketplace'),
           (new.buyer_org_id, 'expense', new.subtotal + new.shipping, new.vat, current_date, 'suppliers', 'TUNNEL ' || new.number, new.id, 'marketplace')
    on conflict do nothing;
  end if;
  return new;
end; $$;
create trigger orders_finance after update of status on public.orders for each row execute function public.orders_post_finance();

-- ---------------------------------------------------------------------------
-- Access helpers + RLS
-- ---------------------------------------------------------------------------
create or replace function public.can_see_project(p_project uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.projects p where p.id = p_project and (
    public.has_org_permission(p.org_id, 'projects.view_all') or p.manager_id = auth.uid()
    or exists (select 1 from public.project_members pm where pm.project_id = p.id and pm.user_id = auth.uid())));
$$;

alter table public.contacts enable row level security;
alter table public.projects enable row level security;
alter table public.project_members enable row level security;
alter table public.tasks enable row level security;
alter table public.time_entries enable row level security;
alter table public.doc_counters enable row level security;
alter table public.biz_documents enable row level security;
alter table public.finance_entries enable row level security;

create policy contacts_read on public.contacts for select to authenticated using (public.has_org_permission(org_id, 'clients.view'));
create policy contacts_write on public.contacts for all to authenticated
  using (public.has_org_permission(org_id, 'clients.manage')) with check (public.has_org_permission(org_id, 'clients.manage'));

-- checks the row's own columns (a function lookup can't see a row during INSERT ... RETURNING)
create policy projects_read on public.projects for select to authenticated
  using (public.is_org_member(org_id) and (public.has_org_permission(org_id, 'projects.view_all') or manager_id = auth.uid()
         or exists (select 1 from public.project_members pm where pm.project_id = projects.id and pm.user_id = auth.uid())));
create policy projects_insert on public.projects for insert to authenticated with check (public.has_org_permission(org_id, 'projects.manage'));
create policy projects_update on public.projects for update to authenticated
  using (public.has_org_permission(org_id, 'projects.manage')) with check (public.has_org_permission(org_id, 'projects.manage'));
create policy projects_delete on public.projects for delete to authenticated using (public.has_org_permission(org_id, 'projects.manage'));

create policy pm_read on public.project_members for select to authenticated using (public.can_see_project(project_id));
create or replace function public.can_manage_project(p_project uuid, p_user uuid default null)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.projects p where p.id = p_project and public.has_org_permission(p.org_id, 'projects.manage')
    and (p_user is null or exists (select 1 from public.memberships m where m.org_id = p.org_id and m.user_id = p_user)));
$$;
create policy pm_insert on public.project_members for insert to authenticated with check (public.can_manage_project(project_id, user_id));
create policy pm_delete on public.project_members for delete to authenticated using (public.can_manage_project(project_id));

create policy tasks_read on public.tasks for select to authenticated
  using (public.is_org_member(org_id) and (assignee_id = auth.uid() or public.has_org_permission(org_id, 'projects.view_all')
         or (project_id is not null and public.can_see_project(project_id))));
create policy tasks_insert on public.tasks for insert to authenticated
  with check (public.has_org_permission(org_id, 'projects.manage') and created_by = auth.uid());
create policy tasks_update_manager on public.tasks for update to authenticated
  using (public.has_org_permission(org_id, 'projects.manage')) with check (public.has_org_permission(org_id, 'projects.manage'));
create policy tasks_delete on public.tasks for delete to authenticated using (public.has_org_permission(org_id, 'projects.manage'));

-- Assignees may change only the status of their own tasks.
create or replace function public.set_task_status(p_task uuid, p_status public.task_status)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.tasks set status = p_status
   where id = p_task and (assignee_id = auth.uid() or public.has_org_permission(org_id, 'projects.manage'));
  if not found then raise exception 'forbidden'; end if;
end; $$;

create policy time_read on public.time_entries for select to authenticated
  using (user_id = auth.uid() or public.has_org_permission(org_id, 'projects.view_all'));
create policy time_insert on public.time_entries for insert to authenticated
  with check (user_id = auth.uid() and public.is_org_member(org_id));
create policy time_delete on public.time_entries for delete to authenticated using (user_id = auth.uid());

create policy docs_read on public.biz_documents for select to authenticated
  using (public.has_org_permission(org_id, 'orders.view') or public.has_org_permission(org_id, 'finance.view'));
create policy docs_insert on public.biz_documents for insert to authenticated
  with check (public.has_org_permission(org_id, 'orders.manage') and created_by = auth.uid());
create policy docs_update on public.biz_documents for update to authenticated
  using (public.has_org_permission(org_id, 'orders.manage')) with check (public.has_org_permission(org_id, 'orders.manage'));
create policy docs_delete on public.biz_documents for delete to authenticated
  using (public.has_org_permission(org_id, 'orders.manage') and status = 'draft');

create policy fin_read on public.finance_entries for select to authenticated using (public.has_org_permission(org_id, 'finance.view'));
create policy fin_insert on public.finance_entries for insert to authenticated
  with check (public.has_org_permission(org_id, 'finance.manage') and source = 'manual' and created_by = auth.uid());
create policy fin_update on public.finance_entries for update to authenticated
  using (public.has_org_permission(org_id, 'finance.manage') and source = 'manual')
  with check (public.has_org_permission(org_id, 'finance.manage') and source = 'manual');
create policy fin_delete on public.finance_entries for delete to authenticated
  using (public.has_org_permission(org_id, 'finance.manage') and source = 'manual');

-- ---------------------------------------------------------------------------
-- Reporting
-- ---------------------------------------------------------------------------
create or replace function public.finance_summary(p_org uuid, p_from date, p_to date)
returns table(month date, income bigint, expenses bigint, profit bigint)
language sql stable security definer set search_path = public as $$
  select date_trunc('month', entry_date)::date,
         coalesce(sum(amount) filter (where kind = 'income'), 0),
         coalesce(sum(amount) filter (where kind = 'expense'), 0),
         coalesce(sum(amount) filter (where kind = 'income'), 0) - coalesce(sum(amount) filter (where kind = 'expense'), 0)
  from public.finance_entries
  where org_id = p_org and entry_date between p_from and p_to and public.has_org_permission(p_org, 'finance.view')
  group by 1 order by 1;
$$;

create or replace function public.project_profitability(p_org uuid)
returns table(project_id uuid, title text, status public.project_status, budget int, income bigint, expenses bigint, profit bigint, minutes bigint)
language sql stable security definer set search_path = public as $$
  select p.id, p.title, p.status, p.budget,
    coalesce((select sum(amount) from public.finance_entries f where f.project_id = p.id and f.kind = 'income'), 0),
    coalesce((select sum(amount) from public.finance_entries f where f.project_id = p.id and f.kind = 'expense'), 0),
    coalesce((select sum(case when kind = 'income' then amount else -amount end) from public.finance_entries f where f.project_id = p.id), 0),
    coalesce((select sum(minutes) from public.time_entries t where t.project_id = p.id), 0)
  from public.projects p
  where p.org_id = p_org and public.has_org_permission(p_org, 'finance.view')
  order by p.created_at desc;
$$;

-- grants
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('tasks_before_write','biz_documents_before_write','orders_post_finance','can_see_project',
      'set_task_status','finance_summary','project_profitability','can_manage_project')
  loop execute format('revoke execute on function %s from public, anon, authenticated', f); end loop;
end $$;
grant execute on function public.can_see_project(uuid) to authenticated;
grant execute on function public.can_manage_project(uuid, uuid) to authenticated;
grant execute on function public.set_task_status(uuid, public.task_status) to authenticated;
grant execute on function public.finance_summary(uuid, date, date) to authenticated;
grant execute on function public.project_profitability(uuid) to authenticated;
