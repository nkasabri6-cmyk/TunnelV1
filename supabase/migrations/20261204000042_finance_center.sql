-- M42: Finance center for every business — collection (receivables, partial payments, reminders), supplier and
-- freelancer bills, fixed expenses / subscriptions and recurring charges, budget vs actual, cash-flow forecast,
-- management reports, and a clean split between a client's media budget and the agency's own income.
-- Nothing here moves money: payments are recorded, never charged. Reminders go through the email outbox,
-- which only sends when the platform's master switch is on (it is off in the demo and until approval).

-- ---------------------------------------------------------------------------
-- Documents: due date for invoice records (default 30 days after issue)
-- ---------------------------------------------------------------------------
alter table public.biz_documents add column if not exists due_date date;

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
  if new.kind = 'invoice_record' and new.due_date is null then new.due_date := new.issue_date + 30; end if;
  if new.kind <> 'invoice_record' then new.due_date := null; end if;
  if new.client_id is not null and not exists (select 1 from public.contacts c where c.id = new.client_id and c.org_id = new.org_id) then
    raise exception 'client belongs to another workspace';
  end if;
  -- once payments exist the amount can't drop below what was already paid
  if tg_op = 'UPDATE' and new.total < coalesce((select sum(amount) from public.doc_payments p where p.document_id = new.id), 0) then
    raise exception 'total below payments';
  end if;
  return new;
end; $$;

-- ---------------------------------------------------------------------------
-- Finance entries: where an entry came from, and media budget pass-through
-- ---------------------------------------------------------------------------
alter table public.finance_entries drop constraint if exists finance_entries_source_check;
alter table public.finance_entries add constraint finance_entries_source_check
  check (source in ('manual', 'marketplace', 'payment', 'recurring', 'bill'));
-- a client's media budget (money passed to Meta/Google/outdoor owners) is not the agency's income or cost
alter table public.finance_entries add column if not exists is_media boolean not null default false;

-- ---------------------------------------------------------------------------
-- Payments received against an invoice record (partial payments allowed)
-- ---------------------------------------------------------------------------
create table public.doc_payments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  document_id uuid not null references public.biz_documents(id) on delete cascade,
  amount int not null check (amount > 0),            -- agorot incl. VAT, as received
  paid_on date not null default current_date,
  method text not null default 'bank_transfer' check (method in ('bank_transfer', 'credit_card', 'bit', 'cash', 'check', 'other')),
  reference text check (reference is null or char_length(reference) <= 80),
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index doc_payments_doc_idx on public.doc_payments(document_id);
alter table public.finance_entries add column if not exists payment_id uuid references public.doc_payments(id) on delete cascade;
create unique index if not exists finance_payment_once on public.finance_entries(payment_id) where payment_id is not null;

create or replace function public.doc_payments_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare d public.biz_documents; v_paid bigint;
begin
  select * into d from public.biz_documents where id = new.document_id for update;
  if d.id is null or d.org_id <> new.org_id then raise exception 'document belongs to another workspace'; end if;
  if d.kind <> 'invoice_record' then raise exception 'payments are recorded on invoice records only'; end if;
  if d.status in ('draft', 'cancelled', 'rejected') then raise exception 'document is not open'; end if;
  select coalesce(sum(amount), 0) into v_paid from public.doc_payments where document_id = d.id;
  if v_paid + new.amount > d.total then raise exception 'payment exceeds balance'; end if;
  if new.paid_on > (now() at time zone 'Asia/Jerusalem')::date then raise exception 'payment date in the future'; end if;
  return new;
end; $$;
create trigger doc_payments_guard before insert on public.doc_payments for each row execute function public.doc_payments_guard();

-- received money is income: split into before-VAT and VAT in the document's own ratio; full payment marks it paid
create or replace function public.doc_payments_after()
returns trigger language plpgsql security definer set search_path = public as $$
declare d public.biz_documents; v_net int; v_paid bigint;
begin
  if tg_op = 'INSERT' then
    select * into d from public.biz_documents where id = new.document_id;
    v_net := case when d.total > 0 then round(new.amount::numeric * d.subtotal / d.total) else new.amount end;
    insert into public.finance_entries(org_id, kind, amount, vat, entry_date, category, description, contact_id, project_id, document_id, source, payment_id, created_by)
    values (d.org_id, 'income', v_net, new.amount - v_net, new.paid_on, 'sales', left('#' || d.number || coalesce(' · ' || new.reference, ''), 500),
            d.client_id, d.project_id, d.id, 'payment', new.id, new.created_by);
    select coalesce(sum(amount), 0) into v_paid from public.doc_payments where document_id = d.id;
    if v_paid >= d.total and d.status <> 'paid' then
      update public.biz_documents set status = 'paid' where id = d.id;
    end if;
    return new;
  end if;
  -- delete: the income entry goes with it (cascade); a fully paid document becomes open again
  update public.biz_documents set status = 'sent' where id = old.document_id and status = 'paid'
    and coalesce((select sum(amount) from public.doc_payments where document_id = old.document_id), 0) < total;
  return old;
end; $$;
create trigger doc_payments_after after insert or delete on public.doc_payments for each row execute function public.doc_payments_after();

alter table public.doc_payments enable row level security;
create policy docpay_read on public.doc_payments for select to authenticated using (public.has_org_permission(org_id, 'finance.view'));
create policy docpay_insert on public.doc_payments for insert to authenticated with check (public.has_org_permission(org_id, 'finance.manage'));
create policy docpay_delete on public.doc_payments for delete to authenticated using (public.has_org_permission(org_id, 'finance.manage'));
grant select, insert, delete on public.doc_payments to authenticated;

-- ---------------------------------------------------------------------------
-- Payment reminders (email through the outbox, or a note that the client was called)
-- ---------------------------------------------------------------------------
create table public.payment_reminders (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  document_id uuid not null references public.biz_documents(id) on delete cascade,
  channel text not null check (channel in ('email', 'phone', 'whatsapp', 'other')),
  outbox_id uuid references public.email_outbox(id) on delete set null,
  note text check (note is null or char_length(note) <= 300),
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index payment_reminders_doc_idx on public.payment_reminders(document_id, created_at desc);
alter table public.payment_reminders enable row level security;
create policy payrem_read on public.payment_reminders for select to authenticated using (public.has_org_permission(org_id, 'finance.view'));
grant select on public.payment_reminders to authenticated;

/** Send (or log) a payment reminder for an open invoice record. Email at most once a day per document. */
create or replace function public.send_payment_reminder(p_doc uuid, p_channel text default 'email', p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare d public.biz_documents; c public.contacts; o public.organizations; v_bal bigint; v_out uuid; v_id uuid;
begin
  select * into d from public.biz_documents where id = p_doc;
  if d.id is null or not public.has_org_permission(d.org_id, 'finance.manage') then raise exception 'forbidden'; end if;
  if d.kind <> 'invoice_record' or d.status not in ('sent', 'accepted') then raise exception 'document is not open'; end if;
  if p_channel not in ('email', 'phone', 'whatsapp', 'other') then raise exception 'invalid channel'; end if;
  v_bal := d.total - coalesce((select sum(amount) from public.doc_payments where document_id = d.id), 0);
  if v_bal <= 0 then raise exception 'nothing due'; end if;
  if p_channel = 'email' then
    select * into c from public.contacts where id = d.client_id;
    if c.email is null then raise exception 'client has no email'; end if;
    if exists (select 1 from public.payment_reminders r where r.document_id = d.id and r.channel = 'email' and r.created_at > now() - interval '20 hours') then
      raise exception 'already reminded today';
    end if;
    select * into o from public.organizations where id = d.org_id;
    v_out := public.email_enqueue('pay.reminder', null,
      jsonb_build_object('amount', to_char(v_bal / 100.0, 'FM999,999,990.00') || ' ₪', 'order_number', o.name || ' · #' || d.number,
                         'name', c.name, 'summary', o.name || ' #' || d.number),
      'payrem:' || d.id || ':' || to_char(now(), 'YYYYMMDDHH24MI'), d.org_id, c.email::text);
  end if;
  insert into public.payment_reminders(org_id, document_id, channel, outbox_id, note)
  values (d.org_id, d.id, p_channel, v_out, nullif(left(trim(coalesce(p_note, '')), 300), ''))
  returning id into v_id;
  return v_id;
end; $$;

/** Open invoice records with what was paid, what's left, how late, and the last reminder. */
create or replace function public.receivables(p_org uuid)
returns table(id uuid, number int, client_id uuid, client_name text, client_email boolean, issue_date date, due_date date,
              total int, paid bigint, balance bigint, days_late int, reminders bigint, last_reminder timestamptz)
language sql stable security definer set search_path = public as $$
  select d.id, d.number, d.client_id, c.name, c.email is not null, d.issue_date, d.due_date, d.total,
         coalesce(p.paid, 0), d.total - coalesce(p.paid, 0),
         greatest(((now() at time zone 'Asia/Jerusalem')::date - coalesce(d.due_date, d.issue_date + 30)), 0),
         coalesce(r.n, 0), r.last
  from public.biz_documents d
  left join public.contacts c on c.id = d.client_id
  left join lateral (select sum(amount) paid from public.doc_payments x where x.document_id = d.id) p on true
  left join lateral (select count(*) n, max(created_at) last from public.payment_reminders y where y.document_id = d.id) r on true
  where d.org_id = p_org and d.kind = 'invoice_record' and d.status in ('sent', 'accepted')
    and d.total - coalesce(p.paid, 0) > 0 and public.has_org_permission(p_org, 'finance.view')
  order by coalesce(d.due_date, d.issue_date + 30), d.number;
$$;

-- ---------------------------------------------------------------------------
-- Bills from suppliers and freelancers (accounts payable)
-- ---------------------------------------------------------------------------
create table public.bills (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  supplier_id uuid references public.contacts(id) on delete set null,
  description text not null check (char_length(description) between 2 and 200),
  reference text check (reference is null or char_length(reference) <= 80),   -- the supplier's invoice number
  amount int not null check (amount >= 0),                                      -- agorot before VAT
  vat int not null default 0 check (vat >= 0),
  issue_date date not null default current_date,
  due_date date not null default (current_date + 30),
  status text not null default 'open' check (status in ('open', 'paid', 'cancelled')),
  paid_on date,
  method text check (method is null or method in ('bank_transfer', 'credit_card', 'bit', 'cash', 'check', 'other')),
  category text not null default 'suppliers' check (category ~ '^[a-z_]{2,30}$'),
  project_id uuid references public.projects(id) on delete set null,
  is_media boolean not null default false,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  check (due_date >= issue_date),
  check ((status = 'paid') = (paid_on is not null))
);
create index bills_org_idx on public.bills(org_id, status, due_date);
alter table public.finance_entries add column if not exists bill_id uuid references public.bills(id) on delete cascade;
create unique index if not exists finance_bill_once on public.finance_entries(bill_id) where bill_id is not null;

create or replace function public.bills_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then new.org_id := old.org_id; end if;
  if new.supplier_id is not null and not exists (select 1 from public.contacts c where c.id = new.supplier_id and c.org_id = new.org_id) then
    raise exception 'supplier belongs to another workspace';
  end if;
  if new.project_id is not null and not exists (select 1 from public.projects p where p.id = new.project_id and p.org_id = new.org_id) then
    raise exception 'project belongs to another workspace';
  end if;
  if new.status = 'paid' and new.paid_on is null then new.paid_on := (now() at time zone 'Asia/Jerusalem')::date; end if;
  if new.status <> 'paid' then new.paid_on := null; new.method := null; end if;
  return new;
end; $$;
create trigger bills_guard before insert or update on public.bills for each row execute function public.bills_guard();

-- paying a bill records the expense; un-paying or cancelling removes it
create or replace function public.bills_after()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from public.finance_entries where bill_id = new.id;
  if new.status = 'paid' then
    insert into public.finance_entries(org_id, kind, amount, vat, entry_date, category, description, contact_id, project_id, source, bill_id, is_media, created_by)
    values (new.org_id, 'expense', new.amount, new.vat, new.paid_on, new.category, left(new.description || coalesce(' · ' || new.reference, ''), 500),
            new.supplier_id, new.project_id, 'bill', new.id, new.is_media, auth.uid());
  end if;
  return new;
end; $$;
create trigger bills_after after insert or update on public.bills for each row execute function public.bills_after();

alter table public.bills enable row level security;
create policy bills_read on public.bills for select to authenticated using (public.has_org_permission(org_id, 'finance.view'));
create policy bills_write on public.bills for all to authenticated
  using (public.has_org_permission(org_id, 'finance.manage')) with check (public.has_org_permission(org_id, 'finance.manage'));
grant select, insert, update, delete on public.bills to authenticated;

-- ---------------------------------------------------------------------------
-- Fixed expenses, software subscriptions and recurring charges (retainers)
-- ---------------------------------------------------------------------------
create table public.recurring_items (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  kind public.entry_kind not null,
  title text not null check (char_length(title) between 2 and 120),
  amount int not null check (amount > 0),            -- agorot before VAT
  vat_rate numeric(4,2) not null default 0.18 check (vat_rate in (0, 0.18)),
  category text not null default 'general' check (category ~ '^[a-z_]{2,30}$'),
  contact_id uuid references public.contacts(id) on delete set null,
  project_id uuid references public.projects(id) on delete set null,
  every text not null default 'month' check (every in ('month', 'quarter', 'year')),
  next_date date not null,
  end_date date,
  is_subscription boolean not null default false,    -- software / service subscription
  is_media boolean not null default false,
  -- income only: issue an invoice record each period (so it shows in collection) instead of booking income directly
  issue_document boolean not null default false,
  active boolean not null default true,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  check (end_date is null or end_date >= next_date),
  check (not issue_document or (kind = 'income' and contact_id is not null))
);
create index recurring_org_idx on public.recurring_items(org_id, active, next_date);
alter table public.finance_entries add column if not exists recurring_id uuid references public.recurring_items(id) on delete set null;
create unique index if not exists finance_recurring_once on public.finance_entries(recurring_id, entry_date) where recurring_id is not null;
alter table public.biz_documents add column if not exists recurring_id uuid references public.recurring_items(id) on delete set null;
create unique index if not exists docs_recurring_once on public.biz_documents(recurring_id, issue_date) where recurring_id is not null;

create or replace function public.recurring_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then new.org_id := old.org_id; end if;
  if new.contact_id is not null and not exists (select 1 from public.contacts c where c.id = new.contact_id and c.org_id = new.org_id) then
    raise exception 'contact belongs to another workspace';
  end if;
  if new.project_id is not null and not exists (select 1 from public.projects p where p.id = new.project_id and p.org_id = new.org_id) then
    raise exception 'project belongs to another workspace';
  end if;
  return new;
end; $$;
create trigger recurring_guard before insert or update on public.recurring_items for each row execute function public.recurring_guard();

alter table public.recurring_items enable row level security;
create policy recurring_read on public.recurring_items for select to authenticated using (public.has_org_permission(org_id, 'finance.view'));
create policy recurring_write on public.recurring_items for all to authenticated
  using (public.has_org_permission(org_id, 'finance.manage')) with check (public.has_org_permission(org_id, 'finance.manage'));
grant select, insert, update, delete on public.recurring_items to authenticated;

create or replace function public.recurring_step(p_every text)
returns interval language sql immutable set search_path = '' as $$
  select case p_every when 'quarter' then interval '3 months' when 'year' then interval '1 year' else interval '1 month' end;
$$;

/** Book every recurring item whose date has come (up to today, Israel time). Safe to run again: each period posts once. */
create or replace function public.recurring_post_due(p_org uuid)
returns int language plpgsql security definer set search_path = public as $$
declare r public.recurring_items; v_today date := (now() at time zone 'Asia/Jerusalem')::date; v_n int := 0; v_guard int; v_vat int;
begin
  if not public.has_org_permission(p_org, 'finance.manage') then raise exception 'forbidden'; end if;
  for r in select * from public.recurring_items where org_id = p_org and active and next_date <= v_today for update loop
    v_guard := 0;
    while r.next_date <= v_today and (r.end_date is null or r.next_date <= r.end_date) and v_guard < 36 loop
      v_vat := round(r.amount * r.vat_rate);
      if r.issue_document then
        insert into public.biz_documents(org_id, kind, client_id, project_id, status, issue_date, items, vat_exempt, recurring_id, created_by)
        values (r.org_id, 'invoice_record', r.contact_id, r.project_id, 'sent', r.next_date,
                jsonb_build_array(jsonb_build_object('description', r.title, 'qty', 1, 'unit_price', r.amount)), r.vat_rate = 0, r.id, auth.uid())
        on conflict do nothing;
      else
        insert into public.finance_entries(org_id, kind, amount, vat, entry_date, category, description, contact_id, project_id, source, recurring_id, is_media, created_by)
        values (r.org_id, r.kind, r.amount, v_vat, r.next_date, r.category, r.title, r.contact_id, r.project_id, 'recurring', r.id, r.is_media, auth.uid())
        on conflict do nothing;
      end if;
      if found then v_n := v_n + 1; end if;
      r.next_date := (r.next_date + public.recurring_step(r.every))::date;
      v_guard := v_guard + 1;
    end loop;
    update public.recurring_items set next_date = r.next_date,
      active = case when r.end_date is not null and r.next_date > r.end_date then false else active end
    where id = r.id;
  end loop;
  return v_n;
end; $$;

-- ---------------------------------------------------------------------------
-- Budgets per month and category
-- ---------------------------------------------------------------------------
create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  kind public.entry_kind not null default 'expense',
  category text not null check (category ~ '^[a-z_]{2,30}$'),
  amount int not null check (amount >= 0),
  created_at timestamptz not null default now(),
  unique (org_id, month, kind, category)
);
alter table public.budgets enable row level security;
create policy budgets_read on public.budgets for select to authenticated using (public.has_org_permission(org_id, 'finance.view'));
create policy budgets_write on public.budgets for all to authenticated
  using (public.has_org_permission(org_id, 'finance.manage')) with check (public.has_org_permission(org_id, 'finance.manage'));
grant select, insert, update, delete on public.budgets to authenticated;

/** Budget vs actual for one month (media pass-through excluded from actuals). */
create or replace function public.budget_vs_actual(p_org uuid, p_month date)
returns table(kind public.entry_kind, category text, budget bigint, actual bigint)
language sql stable security definer set search_path = public as $$
  with m as (select date_trunc('month', p_month)::date s),
  b as (select x.kind, x.category, x.amount from public.budgets x, m where x.org_id = p_org and x.month = m.s),
  a as (select f.kind, f.category, sum(f.amount) amount from public.finance_entries f, m
        where f.org_id = p_org and not f.is_media and f.entry_date >= m.s and f.entry_date < (m.s + interval '1 month')::date group by 1, 2)
  select coalesce(b.kind, a.kind), coalesce(b.category, a.category), coalesce(b.amount, 0)::bigint, coalesce(a.amount, 0)::bigint
  from b full join a on a.kind = b.kind and a.category = b.category
  where public.has_org_permission(p_org, 'finance.view')
  order by 1, 3 desc, 4 desc;
$$;

-- ---------------------------------------------------------------------------
-- Summary (redefined: media budget is reported apart and kept out of income, expenses and profit)
-- ---------------------------------------------------------------------------
drop function if exists public.finance_summary(uuid, date, date);
create function public.finance_summary(p_org uuid, p_from date, p_to date)
returns table(month date, income bigint, expenses bigint, profit bigint, media_in bigint, media_out bigint)
language sql stable security definer set search_path = public as $$
  select date_trunc('month', entry_date)::date,
         coalesce(sum(amount) filter (where kind = 'income' and not is_media), 0),
         coalesce(sum(amount) filter (where kind = 'expense' and not is_media), 0),
         coalesce(sum(amount) filter (where kind = 'income' and not is_media), 0) - coalesce(sum(amount) filter (where kind = 'expense' and not is_media), 0),
         coalesce(sum(amount) filter (where kind = 'income' and is_media), 0),
         coalesce(sum(amount) filter (where kind = 'expense' and is_media), 0)
  from public.finance_entries
  where org_id = p_org and entry_date between p_from and p_to and public.has_org_permission(p_org, 'finance.view')
  group by 1 order by 1;
$$;

/** Management report rows: totals by category and by client/supplier for a period. */
create or replace function public.finance_breakdown(p_org uuid, p_from date, p_to date)
returns table(dim text, kind public.entry_kind, key text, label text, amount bigint, vat bigint, entries bigint)
language sql stable security definer set search_path = public as $$
  select 'category', f.kind, f.category, f.category, sum(f.amount), sum(f.vat), count(*)
  from public.finance_entries f
  where f.org_id = p_org and not f.is_media and f.entry_date between p_from and p_to and public.has_org_permission(p_org, 'finance.view')
  group by f.kind, f.category
  union all
  select 'contact', f.kind, coalesce(f.contact_id::text, '-'), coalesce(c.name, '-'), sum(f.amount), sum(f.vat), count(*)
  from public.finance_entries f left join public.contacts c on c.id = f.contact_id
  where f.org_id = p_org and not f.is_media and f.entry_date between p_from and p_to and public.has_org_permission(p_org, 'finance.view')
  group by f.kind, f.contact_id, c.name
  order by 1, 2, 5 desc;
$$;

/** Expected money in and out per month: open invoices and bills by due date (late ones count now) plus recurring items. */
create or replace function public.cashflow_forecast(p_org uuid, p_months int default 6)
returns table(month date, expected_in bigint, expected_out bigint, net bigint)
language sql stable security definer set search_path = public as $$
  with t as (select (now() at time zone 'Asia/Jerusalem')::date d),
  months as (select (date_trunc('month', t.d) + make_interval(months => g))::date m from t, generate_series(0, least(greatest(p_months, 1), 24) - 1) g),
  last_m as (select max(m) lm from months),
  flows as (
    select greatest(date_trunc('month', coalesce(r.due_date, r.issue_date + 30)), date_trunc('month', t.d))::date m, r.balance amt, 'in' dir
    from public.receivables(p_org) r, t
    union all
    select greatest(date_trunc('month', b.due_date), date_trunc('month', t.d))::date, b.amount + b.vat, 'out'
    from public.bills b, t where b.org_id = p_org and b.status = 'open'
    union all
    select date_trunc('month', o.d)::date, round(i.amount * (1 + i.vat_rate))::bigint, case i.kind when 'income' then 'in' else 'out' end
    from public.recurring_items i, last_m, t,
      lateral (select (i.next_date + public.recurring_step(i.every) * g)::date d from generate_series(0, 48) g) o
    where i.org_id = p_org and i.active and o.d >= t.d and o.d < (last_m.lm + interval '1 month')::date
      and (i.end_date is null or o.d <= i.end_date)
  )
  select months.m,
         coalesce(sum(f.amt) filter (where f.dir = 'in'), 0)::bigint,
         coalesce(sum(f.amt) filter (where f.dir = 'out'), 0)::bigint,
         (coalesce(sum(f.amt) filter (where f.dir = 'in'), 0) - coalesce(sum(f.amt) filter (where f.dir = 'out'), 0))::bigint
  from months left join flows f on f.m = months.m
  where public.has_org_permission(p_org, 'finance.view')
  group by months.m order by months.m;
$$;

-- grants: triggers are internal; reporting/action functions for signed-in users only (each checks permission)
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('doc_payments_guard','doc_payments_after','bills_guard','bills_after','recurring_guard',
      'send_payment_reminder','receivables','recurring_post_due','budget_vs_actual','finance_summary','finance_breakdown','cashflow_forecast','recurring_step')
  loop execute format('revoke execute on function %s from public, anon, authenticated', f); end loop;
end $$;
grant execute on function public.send_payment_reminder(uuid, text, text) to authenticated;
grant execute on function public.receivables(uuid) to authenticated;
grant execute on function public.recurring_post_due(uuid) to authenticated;
grant execute on function public.budget_vs_actual(uuid, date) to authenticated;
grant execute on function public.finance_summary(uuid, date, date) to authenticated;
grant execute on function public.finance_breakdown(uuid, date, date) to authenticated;
grant execute on function public.cashflow_forecast(uuid, int) to authenticated;
grant execute on function public.recurring_step(text) to authenticated;
