-- M41: Operations per business type — the field work each kind of business actually runs.
--   jobs: production runs (print), shoots (photo/video), measurements and installations (signage), events, deliveries;
--         with time, place, client/project/order, crew, checklist and measurements.
--   resources: machines, equipment, vehicles, locations and materials (with stock). Equipment, machines, vehicles and
--         locations can't be double-booked; materials used on a job come off stock when the job is done.
--   time entries (from M12): now also on jobs, billable or not; team workload report.
--   media kit: an influencer's public kit — audience numbers are self-reported and always labelled so.
-- Which modules a workspace sees follows its business types (see src/lib/domain/modules.ts).

create table public.resources (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  kind text not null check (kind in ('machine', 'equipment', 'vehicle', 'location', 'material')),
  name text not null check (char_length(name) between 1 and 120),
  unit text check (unit is null or char_length(unit) <= 20),
  stock numeric(12,2) check (stock is null or stock >= -999999),
  min_stock numeric(12,2) check (min_stock is null or min_stock >= 0),
  notes text check (notes is null or char_length(notes) <= 1000),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index resources_org on public.resources(org_id, kind);
alter table public.resources enable row level security;
create policy resources_read on public.resources for select to authenticated using (public.is_org_member(org_id));
create policy resources_write on public.resources for all to authenticated
  using (public.has_org_permission(org_id, 'projects.manage')) with check (public.has_org_permission(org_id, 'projects.manage'));

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  kind text not null check (kind in ('production_run', 'shoot', 'measurement', 'installation', 'event', 'delivery', 'meeting', 'other')),
  title text not null check (char_length(title) between 2 and 160),
  status text not null default 'planned' check (status in ('planned', 'in_progress', 'done', 'cancelled')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  location text check (location is null or char_length(location) <= 200),
  client_id uuid references public.contacts(id) on delete set null,
  project_id uuid references public.projects(id) on delete set null,
  order_id uuid references public.orders(id) on delete set null,
  notes text check (notes is null or char_length(notes) <= 4000),
  checklist jsonb not null default '[]' check (jsonb_typeof(checklist) = 'array' and jsonb_array_length(checklist) <= 60),
  measurements jsonb not null default '[]' check (jsonb_typeof(measurements) = 'array' and jsonb_array_length(measurements) <= 60),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at and ends_at - starts_at <= interval '21 days')
);
create index jobs_org_time on public.jobs(org_id, starts_at);
create trigger jobs_touch before update on public.jobs for each row execute function public.touch_updated_at();
alter table public.jobs enable row level security;
create policy jobs_write on public.jobs for all to authenticated
  using (public.has_org_permission(org_id, 'projects.manage')) with check (public.has_org_permission(org_id, 'projects.manage'));
/** Links must stay inside the workspace (or be an order it sells or buys). */
create or replace function public.jobs_guard() returns trigger language plpgsql set search_path = public as $$
begin
  if new.client_id is not null and not exists (select 1 from public.contacts where id = new.client_id and org_id = new.org_id) then raise exception 'client not in workspace'; end if;
  if new.project_id is not null and not exists (select 1 from public.projects where id = new.project_id and org_id = new.org_id) then raise exception 'project not in workspace'; end if;
  if new.order_id is not null and not exists (select 1 from public.orders where id = new.order_id and (vendor_org_id = new.org_id or buyer_org_id = new.org_id)) then raise exception 'order not in workspace'; end if;
  if tg_op = 'INSERT' then new.created_by := auth.uid(); end if;
  return new;
end; $$;
create trigger jobs_guard before insert or update on public.jobs for each row execute function public.jobs_guard();

create table public.job_crew (
  job_id uuid not null references public.jobs(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text check (role is null or char_length(role) <= 60),
  primary key (job_id, user_id)
);
alter table public.job_crew enable row level security;
/** The job's workspace, read without row security (avoids policy recursion between jobs and crew). */
create or replace function public.job_org(p_job uuid) returns uuid language sql stable security definer set search_path = public as $$
  select org_id from public.jobs where id = p_job;
$$;
create policy job_crew_read on public.job_crew for select to authenticated
  using (user_id = auth.uid() or public.has_org_permission(public.job_org(job_id), 'projects.view_all') or public.has_org_permission(public.job_org(job_id), 'projects.manage'));
create policy job_crew_write on public.job_crew for all to authenticated
  using (public.has_org_permission(public.job_org(job_id), 'projects.manage'))
  with check (public.has_org_permission(public.job_org(job_id), 'projects.manage')
              and exists (select 1 from public.memberships m where m.org_id = public.job_org(job_id) and m.user_id = job_crew.user_id));

create policy jobs_read on public.jobs for select to authenticated
  using (public.has_org_permission(org_id, 'projects.view_all') or public.has_org_permission(org_id, 'projects.manage')
         or exists (select 1 from public.job_crew c where c.job_id = jobs.id and c.user_id = auth.uid()));

create table public.job_resources (
  job_id uuid not null references public.jobs(id) on delete cascade,
  resource_id uuid not null references public.resources(id) on delete cascade,
  qty numeric(12,2) not null default 1 check (qty > 0),
  primary key (job_id, resource_id)
);
alter table public.job_resources enable row level security;
create policy job_resources_read on public.job_resources for select to authenticated
  using (exists (select 1 from public.jobs j where j.id = job_id and public.is_org_member(j.org_id)));
create policy job_resources_write on public.job_resources for all to authenticated
  using (exists (select 1 from public.jobs j where j.id = job_id and public.has_org_permission(j.org_id, 'projects.manage')))
  with check (exists (select 1 from public.jobs j join public.resources r on r.org_id = j.org_id where j.id = job_id and r.id = resource_id and public.has_org_permission(j.org_id, 'projects.manage')));

/** Equipment, machines, vehicles and locations can't be in two active jobs at the same time. */
create or replace function public.job_resource_conflict(p_job uuid, p_resource uuid)
returns text language sql stable security definer set search_path = public as $$
  select o.title from public.jobs j
    join public.resources r on r.id = p_resource and r.kind <> 'material'
    join public.job_resources jr on jr.resource_id = p_resource and jr.job_id <> p_job
    join public.jobs o on o.id = jr.job_id and o.status in ('planned', 'in_progress')
   where j.id = p_job and j.status in ('planned', 'in_progress') and tstzrange(o.starts_at, o.ends_at) && tstzrange(j.starts_at, j.ends_at)
   limit 1;
$$;
create or replace function public.job_resources_guard() returns trigger language plpgsql set search_path = public as $$
declare v_title text;
begin
  v_title := public.job_resource_conflict(new.job_id, new.resource_id);
  if v_title is not null then raise exception 'resource busy: %', v_title; end if;
  return new;
end; $$;
create trigger job_resources_guard before insert or update on public.job_resources for each row execute function public.job_resources_guard();
/** Moving a job in time re-checks its booked resources; finishing it takes used materials off stock (once). */
create or replace function public.jobs_after() returns trigger language plpgsql security definer set search_path = public as $$
declare r record; v_title text;
begin
  if (new.starts_at, new.ends_at, new.status) is distinct from (old.starts_at, old.ends_at, old.status) and new.status in ('planned', 'in_progress') then
    for r in select resource_id from public.job_resources where job_id = new.id loop
      v_title := public.job_resource_conflict(new.id, r.resource_id);
      if v_title is not null then raise exception 'resource busy: %', v_title; end if;
    end loop;
  end if;
  if new.status = 'done' and old.status <> 'done' then
    update public.resources s set stock = coalesce(s.stock, 0) - jr.qty
      from public.job_resources jr where jr.job_id = new.id and jr.resource_id = s.id and s.kind = 'material';
  elsif old.status = 'done' and new.status <> 'done' then
    update public.resources s set stock = coalesce(s.stock, 0) + jr.qty
      from public.job_resources jr where jr.job_id = new.id and jr.resource_id = s.id and s.kind = 'material';
  end if;
  return new;
end; $$;
create trigger jobs_after after update on public.jobs for each row execute function public.jobs_after();

-- time entries exist since M12 (projects); add jobs and billable
alter table public.time_entries add column if not exists job_id uuid references public.jobs(id) on delete set null;
alter table public.time_entries add column if not exists billable boolean not null default true;

/** Workload: planned job hours and logged hours per member over a period. */
create or replace function public.team_workload(p_org uuid, p_from date, p_to date)
returns table(user_id uuid, name text, job_hours numeric, logged_hours numeric, billable_hours numeric, open_tasks int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_org_permission(p_org, 'projects.view_all') then raise exception 'forbidden'; end if;
  return query
  select m.user_id, coalesce(pr.full_name, '—')::text,
    coalesce((select round(sum(extract(epoch from (least(j.ends_at, (p_to + 1)::timestamptz) - greatest(j.starts_at, p_from::timestamptz))) / 3600)::numeric, 1)
                from public.jobs j join public.job_crew c on c.job_id = j.id
               where c.user_id = m.user_id and j.org_id = p_org and j.status <> 'cancelled' and j.starts_at < (p_to + 1)::timestamptz and j.ends_at > p_from::timestamptz), 0),
    coalesce((select round(sum(t.minutes) / 60.0, 1) from public.time_entries t where t.user_id = m.user_id and t.org_id = p_org and t.work_date between p_from and p_to), 0),
    coalesce((select round(sum(t.minutes) / 60.0, 1) from public.time_entries t where t.user_id = m.user_id and t.org_id = p_org and t.billable and t.work_date between p_from and p_to), 0),
    (select count(*)::int from public.tasks k where k.org_id = p_org and k.assignee_id = m.user_id and k.status <> 'done')
  from public.memberships m left join public.profiles pr on pr.id = m.user_id
  where m.org_id = p_org
  order by 2;
end; $$;

create table public.media_kits (
  org_id uuid primary key references public.organizations(id) on delete cascade,
  headline text check (headline is null or char_length(headline) <= 120),
  about text check (about is null or char_length(about) <= 2000),
  audience jsonb not null default '[]' check (jsonb_typeof(audience) = 'array' and jsonb_array_length(audience) <= 10),  -- [{network, handle, followers, avg_views, engagement}] self-reported
  rates jsonb not null default '[]' check (jsonb_typeof(rates) = 'array' and jsonb_array_length(rates) <= 20),           -- [{deliverable, price}] agorot before VAT
  topics text[] not null default '{}' check (cardinality(topics) <= 12),
  brands text[] not null default '{}' check (cardinality(brands) <= 20),
  published boolean not null default false,
  updated_at timestamptz not null default now()
);
create trigger media_kits_touch before update on public.media_kits for each row execute function public.touch_updated_at();
alter table public.media_kits enable row level security;
create policy media_kits_public on public.media_kits for select to anon, authenticated using (published and public.is_public_vendor(org_id));
create policy media_kits_members on public.media_kits for select to authenticated using (public.is_org_member(org_id));
create policy media_kits_write on public.media_kits for all to authenticated
  using (public.has_org_permission(org_id, 'catalog.manage')) with check (public.has_org_permission(org_id, 'catalog.manage'));

revoke execute on function public.jobs_guard() from public, anon, authenticated;
revoke execute on function public.job_org(uuid) from public, anon;
grant execute on function public.job_org(uuid) to authenticated;
revoke execute on function public.job_resources_guard() from public, anon, authenticated;
revoke execute on function public.jobs_after() from public, anon, authenticated;
revoke execute on function public.job_resource_conflict(uuid, uuid) from public, anon;
grant execute on function public.job_resource_conflict(uuid, uuid) to authenticated;
revoke execute on function public.team_workload(uuid, date, date) from public, anon;
grant execute on function public.team_workload(uuid, date, date) to authenticated;

/** A time entry's job must belong to the same workspace. */
create or replace function public.time_entries_job_guard() returns trigger language plpgsql set search_path = public as $$
begin
  if new.job_id is not null and not exists (select 1 from public.jobs where id = new.job_id and org_id = new.org_id) then raise exception 'job not in workspace'; end if;
  return new;
end; $$;
create trigger time_entries_job_guard before insert or update on public.time_entries for each row execute function public.time_entries_job_guard();
revoke execute on function public.time_entries_job_guard() from public, anon, authenticated;
