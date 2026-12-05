-- M64 — Planned budgets per project (production budgets, event budgets and set lists, agency media budgets: 13.1, 13.6, 13.9)
-- and automatic machine assignment for print production runs (13.3).

create table if not exists public.project_budget_lines (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  category text not null check (category in ('crew', 'equipment', 'location', 'set', 'media', 'printing', 'suppliers', 'subcontractors', 'travel', 'talent', 'software', 'other')),
  label text not null check (char_length(label) between 2 and 120),
  planned int not null check (planned between 0 and 1000000000),
  sort int not null default 0,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists project_budget_lines_project on public.project_budget_lines(project_id, sort);
alter table public.project_budget_lines enable row level security;
drop policy if exists budget_lines_read on public.project_budget_lines;
create policy budget_lines_read on public.project_budget_lines for select to authenticated
  using (public.has_org_permission(org_id, 'projects.view_all') or public.has_org_permission(org_id, 'finance.view') or public.has_org_permission(org_id, 'projects.manage'));
drop policy if exists budget_lines_write on public.project_budget_lines;
create policy budget_lines_write on public.project_budget_lines for all to authenticated
  using (public.has_org_permission(org_id, 'projects.manage') or public.has_org_permission(org_id, 'finance.manage'))
  with check ((public.has_org_permission(org_id, 'projects.manage') or public.has_org_permission(org_id, 'finance.manage'))
              and exists (select 1 from public.projects p where p.id = project_id and p.org_id = project_budget_lines.org_id));

/** Planned vs actual per budget line; actual = expenses recorded on the project, matched by line category to the expense category. */
create or replace function public.project_budget(p_project uuid)
returns table(line_id uuid, category text, label text, planned int, actual int)
language sql stable security definer set search_path = public as $$
  with p as (select id, org_id from public.projects where id = p_project
             and (public.has_org_permission(org_id, 'projects.view_all') or public.has_org_permission(org_id, 'finance.view') or public.has_org_permission(org_id, 'projects.manage'))),
  -- expense categories of the finance center, mapped onto budget categories
  exp as (select case when f.is_media or f.category = 'advertising' then 'media' when f.category = 'materials' then 'set' when f.category = 'rent' then 'location'
                      when f.category = 'services' then 'suppliers'
                      when f.category in ('printing', 'suppliers', 'subcontractors', 'software', 'crew', 'equipment', 'travel', 'talent') then f.category else 'other' end as category,
                 sum(f.amount)::int as amount
            from public.finance_entries f join p on f.project_id = p.id and f.org_id = p.org_id
           where f.kind = 'expense' group by 1),
  lines as (select l.* from public.project_budget_lines l join p on l.project_id = p.id),
  first_line as (select distinct on (category) id, category from lines order by category, sort, created_at)
  select l.id, l.category, l.label, l.planned,
         coalesce((select e.amount from exp e where e.category = l.category and l.id = (select fl.id from first_line fl where fl.category = l.category)), 0)
    from lines l
  union all
  -- expenses in categories with no budget line
  select null, e.category, null, 0, e.amount from exp e where not exists (select 1 from lines l where l.category = e.category)
  order by 1 nulls last
$$;
revoke execute on function public.project_budget(uuid) from public, anon;
grant execute on function public.project_budget(uuid) to authenticated;

/** Put a production run on the free machine with the lightest week; refuses when every machine is busy at that time. */
create or replace function public.assign_machine(p_job uuid)
returns text language plpgsql security definer set search_path = public as $$
declare j public.jobs; m record;
begin
  select * into j from public.jobs where id = p_job;
  if j.id is null or not public.has_org_permission(j.org_id, 'projects.manage') then raise exception 'forbidden'; end if;
  if j.starts_at is null or j.ends_at is null then raise exception 'job needs a time'; end if;
  if exists (select 1 from public.job_resources jr join public.resources r on r.id = jr.resource_id and r.kind = 'machine' where jr.job_id = p_job) then
    raise exception 'already assigned'; end if;
  select r.id, r.name into m
    from public.resources r
   where r.org_id = j.org_id and r.kind = 'machine' and r.active
     and not exists (select 1 from public.job_resources jr join public.jobs o on o.id = jr.job_id and o.status in ('planned', 'in_progress')
                      where jr.resource_id = r.id and tstzrange(o.starts_at, o.ends_at) && tstzrange(j.starts_at, j.ends_at))
   order by (select coalesce(sum(extract(epoch from (o.ends_at - o.starts_at))), 0) from public.job_resources jr join public.jobs o on o.id = jr.job_id
              where jr.resource_id = r.id and o.status in ('planned', 'in_progress')
                and o.starts_at >= date_trunc('week', j.starts_at) and o.starts_at < date_trunc('week', j.starts_at) + interval '7 days'), r.name
   limit 1;
  if m.id is null then raise exception 'no free machine'; end if;
  insert into public.job_resources(job_id, resource_id, qty) values (p_job, m.id, 1);
  return m.name;
end $$;
revoke execute on function public.assign_machine(uuid) from public, anon;
grant execute on function public.assign_machine(uuid) to authenticated;

select public.mfa_gate_all();
notify pgrst, 'reload schema';
