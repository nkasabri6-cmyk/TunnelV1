-- M53: project milestones with payments (10.16, 18.5, 22.19 for work managed in the business's own system).
--   A project is split into milestones: title, due date and amount (before VAT). The team marks a milestone done,
--   then bills it: the system opens a payment document (an internal invoice record — not a tax invoice) for the client
--   with that amount, which shows in collection like any other document. When the document is fully paid (payments
--   are recorded in the finance center), the milestone turns paid by itself; if a payment is removed, it goes back.
--   Card payment through TUNNEL for milestones waits for a payment provider (as all real charging does).

create table public.project_milestones (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null check (char_length(title) between 2 and 120),
  due_date date,
  amount int not null default 0 check (amount >= 0 and amount <= 100000000),   -- agorot before VAT
  status text not null default 'planned' check (status in ('planned', 'done', 'billed', 'paid')),
  sort int not null default 0,
  done_at timestamptz,
  document_id uuid references public.biz_documents(id) on delete set null,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create index project_milestones_project on public.project_milestones(project_id, sort, due_date);
alter table public.project_milestones enable row level security;
create policy milestones_read on public.project_milestones for select to authenticated using (public.can_see_project(project_id));

create or replace function public.save_milestone(p_project uuid, p_id uuid, p_title text, p_due date, p_amount int)
returns uuid language plpgsql security definer set search_path = public as $$
declare p public.projects; m public.project_milestones; v uuid;
begin
  select * into p from public.projects where id = p_project;
  if p.id is null or not public.can_manage_project(p_project) then raise exception 'forbidden'; end if;
  if char_length(trim(coalesce(p_title, ''))) not between 2 and 120 or coalesce(p_amount, -1) < 0 then raise exception 'invalid milestone'; end if;
  if p_id is null then
    insert into public.project_milestones(org_id, project_id, title, due_date, amount, sort, created_by)
    values (p.org_id, p_project, trim(p_title), p_due, p_amount,
            coalesce((select max(sort) + 1 from public.project_milestones where project_id = p_project), 0), auth.uid())
    returning id into v;
    return v;
  end if;
  select * into m from public.project_milestones where id = p_id and project_id = p_project;
  if m.id is null then raise exception 'not found'; end if;
  if m.status in ('billed', 'paid') and p_amount <> m.amount then raise exception 'billed amount is locked'; end if;
  update public.project_milestones set title = trim(p_title), due_date = p_due, amount = p_amount where id = p_id;
  return p_id;
end; $$;

create or replace function public.delete_milestone(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare m public.project_milestones;
begin
  select * into m from public.project_milestones where id = p_id;
  if m.id is null or not public.can_manage_project(m.project_id) then raise exception 'forbidden'; end if;
  if m.status in ('billed', 'paid') then raise exception 'billed milestone'; end if;
  delete from public.project_milestones where id = p_id;
end; $$;

/** planned → done, or done → planned (undo before billing). */
create or replace function public.set_milestone_done(p_id uuid, p_done boolean)
returns void language plpgsql security definer set search_path = public as $$
declare m public.project_milestones;
begin
  select * into m from public.project_milestones where id = p_id;
  if m.id is null or not (public.can_manage_project(m.project_id)
     or (public.can_see_project(m.project_id) and public.has_org_permission(m.org_id, 'projects.view'))) then raise exception 'forbidden'; end if;
  if p_done and m.status = 'planned' then
    update public.project_milestones set status = 'done', done_at = now() where id = p_id;
  elsif not p_done and m.status = 'done' then
    update public.project_milestones set status = 'planned', done_at = null where id = p_id;
  else
    raise exception 'invalid transition';
  end if;
end; $$;

/** Bill a milestone: one payment document for the project's client, sent, with the milestone amount. */
create or replace function public.bill_milestone(p_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare m public.project_milestones; p public.projects; v uuid;
begin
  select * into m from public.project_milestones where id = p_id for update;
  if m.id is null then raise exception 'not found'; end if;
  if not (public.has_org_permission(m.org_id, 'finance.manage') or public.has_org_permission(m.org_id, 'orders.manage')) then raise exception 'forbidden'; end if;
  if m.status not in ('planned', 'done') then raise exception 'already billed'; end if;
  if m.amount <= 0 then raise exception 'no amount'; end if;
  select * into p from public.projects where id = m.project_id;
  insert into public.biz_documents(org_id, kind, client_id, project_id, status, items, notes, created_by)
  values (m.org_id, 'invoice_record', p.client_id, p.id, 'sent',
          jsonb_build_array(jsonb_build_object('description', p.title || ' — ' || m.title, 'qty', 1, 'unit_price', m.amount)),
          null, auth.uid())
  returning id into v;
  update public.project_milestones set status = 'billed', document_id = v, done_at = coalesce(done_at, now()) where id = p_id;
  return v;
end; $$;

-- The document decides paid / not paid.
create or replace function public.milestones_follow_document()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status then
    if new.status = 'paid' then
      update public.project_milestones set status = 'paid' where document_id = new.id and status = 'billed';
    elsif old.status = 'paid' then
      update public.project_milestones set status = 'billed' where document_id = new.id and status = 'paid';
    elsif new.status = 'cancelled' then
      update public.project_milestones set status = 'done', document_id = null where document_id = new.id and status = 'billed';
    end if;
  end if;
  return new;
end; $$;
create trigger biz_documents_milestones after update on public.biz_documents for each row execute function public.milestones_follow_document();

create or replace function public.milestones_summary(p_project uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when public.can_see_project(p_project) then jsonb_build_object(
    'total', coalesce(sum(amount), 0), 'billed', coalesce(sum(amount) filter (where status in ('billed', 'paid')), 0),
    'paid', coalesce(sum(amount) filter (where status = 'paid'), 0), 'count', count(*),
    'overdue', count(*) filter (where status in ('planned', 'done') and due_date < current_date)) end
  from public.project_milestones where project_id = p_project;
$$;

revoke execute on function public.save_milestone(uuid, uuid, text, date, int), public.delete_milestone(uuid), public.set_milestone_done(uuid, boolean),
  public.bill_milestone(uuid), public.milestones_follow_document(), public.milestones_summary(uuid) from public, anon;
grant execute on function public.save_milestone(uuid, uuid, text, date, int), public.delete_milestone(uuid), public.set_milestone_done(uuid, boolean),
  public.bill_milestone(uuid), public.milestones_summary(uuid) to authenticated;
grant select on public.project_milestones to authenticated;

-- Fix for M52: a hard-deleted file must not leave a chat message with neither text nor file (it broke the check).
alter table public.team_messages drop constraint if exists team_messages_file_id_fkey;
alter table public.team_messages add constraint team_messages_file_id_fkey foreign key (file_id) references public.file_assets(id) on delete cascade;
