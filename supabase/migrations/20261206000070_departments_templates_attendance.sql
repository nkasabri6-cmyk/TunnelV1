-- M70 — Departments, task templates with dependencies, and attendance (Y4.1, Y4.2, 12.20).
-- * Departments: a business groups its people (production, graphics, sales…); each member belongs to at most one.
-- * Task templates: a named list of steps with day offsets and "after step N" dependencies. Built-in templates exist
--   per business type; a business can save its own. Applying one to a project creates its tasks with due dates and
--   dependencies; a task can't be marked done before the task it waits for.
-- * Attendance: each person clocks in and out (one open shift at a time); managers see hours per person.

-- ---------------------------------------------------------------- departments
create table if not exists public.org_departments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 60),
  lead_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists org_departments_name on public.org_departments(org_id, lower(name));
alter table public.org_departments enable row level security;
drop policy if exists org_departments_read on public.org_departments;
create policy org_departments_read on public.org_departments for select to authenticated using (public.is_org_member(org_id));
drop policy if exists org_departments_write on public.org_departments;
create policy org_departments_write on public.org_departments for all to authenticated
  using (public.has_org_permission(org_id, 'members.manage')) with check (public.has_org_permission(org_id, 'members.manage'));
grant select, insert, update, delete on public.org_departments to authenticated;

alter table public.memberships add column if not exists department_id uuid references public.org_departments(id) on delete set null;

create or replace function public.set_member_department(p_org uuid, p_user uuid, p_department uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_org_permission(p_org, 'members.manage') then raise exception 'forbidden'; end if;
  if p_department is not null and not exists (select 1 from public.org_departments where id = p_department and org_id = p_org) then raise exception 'unknown department'; end if;
  update public.memberships set department_id = p_department where org_id = p_org and user_id = p_user;
  if not found then raise exception 'not a member'; end if;
end $$;
grant execute on function public.set_member_department(uuid, uuid, uuid) to authenticated;

-- ---------------------------------------------------------------- task templates and dependencies
create table if not exists public.task_templates (
  id uuid primary key default gen_random_uuid(),
  org_id uuid references public.organizations(id) on delete cascade,      -- null = built-in, offered by business type
  business_type public.business_type,
  name text not null check (char_length(trim(name)) between 1 and 80),
  name_i18n jsonb,                                                          -- built-in names in he/ar/en
  steps jsonb not null check (jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) between 1 and 40),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check ((org_id is null) = (business_type is not null))
);
create index if not exists task_templates_org on public.task_templates(org_id);
alter table public.task_templates enable row level security;
drop policy if exists task_templates_read on public.task_templates;
create policy task_templates_read on public.task_templates for select to authenticated
  using (org_id is null or public.is_org_member(org_id));
drop policy if exists task_templates_write on public.task_templates;
create policy task_templates_write on public.task_templates for all to authenticated
  using (org_id is not null and public.has_org_permission(org_id, 'projects.manage'))
  with check (org_id is not null and public.has_org_permission(org_id, 'projects.manage'));
grant select, insert, update, delete on public.task_templates to authenticated;

/** A step: {title, offset_days 0–365, after: index of an earlier step or null}. Returns problems (empty = valid). */
create or replace function public.validate_task_steps(p_steps jsonb)
returns text[] language plpgsql immutable set search_path = public as $$
declare s jsonb; i int := 0; e text[] := '{}';
begin
  if jsonb_typeof(p_steps) is distinct from 'array' or jsonb_array_length(p_steps) not between 1 and 40 then return array['steps']; end if;
  for s in select * from jsonb_array_elements(p_steps) loop
    if char_length(trim(coalesce(s->>'title', ''))) not between 1 and 140 then e := e || ('step' || i || '.title'); end if;
    if jsonb_typeof(s->'offset_days') is distinct from 'number' or (s->>'offset_days')::numeric not between 0 and 365 then e := e || ('step' || i || '.offset'); end if;
    if s ? 'after' and s->'after' <> 'null'::jsonb and (jsonb_typeof(s->'after') <> 'number' or (s->>'after')::int < 0 or (s->>'after')::int >= i) then
      e := e || ('step' || i || '.after'); end if;
    i := i + 1;
  end loop;
  return e;
end $$;
create or replace function public.task_templates_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if cardinality(public.validate_task_steps(new.steps)) > 0 then raise exception 'invalid steps: %', public.validate_task_steps(new.steps); end if;
  return new;
end $$;
drop trigger if exists task_templates_guard on public.task_templates;
create trigger task_templates_guard before insert or update on public.task_templates for each row execute function public.task_templates_guard();

alter table public.tasks add column if not exists depends_on uuid references public.tasks(id) on delete set null;

/** A task waits for the task it depends on: it can't be done before that one is. */
create or replace function public.tasks_dependency_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare dep record;
begin
  if new.depends_on is not null then
    select id, org_id, status, title into dep from public.tasks where id = new.depends_on;
    if dep.id is null or dep.org_id <> new.org_id or dep.id = new.id then raise exception 'invalid dependency'; end if;
    if new.status = 'done' and (tg_op = 'INSERT' or old.status is distinct from 'done') and dep.status <> 'done' then
      raise exception 'blocked by: %', dep.title;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists tasks_dependency_guard on public.tasks;
create trigger tasks_dependency_guard before insert or update of status, depends_on on public.tasks for each row execute function public.tasks_dependency_guard();

/** Creates a project's tasks from a template (built-in or the business's own). Returns how many were created. */
create or replace function public.apply_task_template(p_template uuid, p_project uuid, p_start date default current_date)
returns int language plpgsql security definer set search_path = public as $$
declare tpl record; prj record; s jsonb; i int := 0; ids uuid[] := '{}'; tid uuid;
begin
  select id, org_id, title from public.projects where id = p_project into prj;
  if prj.id is null or not public.has_org_permission(prj.org_id, 'projects.manage') then raise exception 'forbidden'; end if;
  select * into tpl from public.task_templates where id = p_template and (org_id is null or org_id = prj.org_id);
  if tpl.id is null then raise exception 'unknown template'; end if;
  for s in select * from jsonb_array_elements(tpl.steps) loop
    insert into public.tasks(org_id, project_id, title, due_date, sort, created_by, depends_on)
    values (prj.org_id, prj.id, trim(s->>'title'), coalesce(p_start, current_date) + (s->>'offset_days')::int, i, auth.uid(),
            case when s ? 'after' and s->'after' <> 'null'::jsonb then ids[(s->>'after')::int + 1] end)
    returning id into tid;
    ids := ids || tid; i := i + 1;
  end loop;
  return i;
end $$;
grant execute on function public.apply_task_template(uuid, uuid, date) to authenticated;

-- Built-in templates per business type (he name in `name`, all three in name_i18n; step titles in Hebrew, the
-- business's working language in the demo — a business can copy and edit them as its own).
delete from public.task_templates where org_id is null;
insert into public.task_templates(business_type, name, name_i18n, steps) values
 ('print_house', 'הזמנת דפוס סטנדרטית', '{"he":"הזמנת דפוס סטנדרטית","ar":"طلب طباعة قياسي","en":"Standard print order"}',
  '[{"title":"בדיקת קבצים","offset_days":0},{"title":"הגהה ללקוח","offset_days":1,"after":0},{"title":"אישור הגהה","offset_days":2,"after":1},{"title":"הדפסה","offset_days":3,"after":2},{"title":"גימור ואריזה","offset_days":4,"after":3},{"title":"בקרת איכות","offset_days":4,"after":4},{"title":"משלוח או איסוף","offset_days":5,"after":5}]'),
 ('ad_agency', 'קמפיין חדש', '{"he":"קמפיין חדש","ar":"حملة جديدة","en":"New campaign"}',
  '[{"title":"פגישת התנעה ובריף","offset_days":0},{"title":"אסטרטגיה וקונספט","offset_days":3,"after":0},{"title":"אישור קונספט מהלקוח","offset_days":5,"after":1},{"title":"הפקת קריאייטיב","offset_days":10,"after":2},{"title":"אישור קריאייטיב","offset_days":12,"after":3},{"title":"עלייה לאוויר","offset_days":14,"after":4},{"title":"דוח ביצועים ראשון","offset_days":21,"after":5}]'),
 ('graphic_designer', 'פרויקט מיתוג', '{"he":"פרויקט מיתוג","ar":"مشروع هوية","en":"Branding project"}',
  '[{"title":"בריף ומחקר","offset_days":0},{"title":"3 סקיצות","offset_days":4,"after":0},{"title":"משוב לקוח","offset_days":6,"after":1},{"title":"סבב תיקונים","offset_days":8,"after":2},{"title":"אישור סופי","offset_days":10,"after":3},{"title":"קבצים פתוחים וספר מותג","offset_days":12,"after":4}]'),
 ('photographer', 'יום צילום', '{"he":"יום צילום","ar":"يوم تصوير","en":"Shoot day"}',
  '[{"title":"תיאום לוקיישן וציוד","offset_days":0},{"title":"רשימת צילומים","offset_days":1,"after":0},{"title":"יום צילום","offset_days":3,"after":1},{"title":"בחירת תמונות","offset_days":5,"after":2},{"title":"עריכה","offset_days":8,"after":3},{"title":"מסירת גלריה","offset_days":9,"after":4}]'),
 ('production_company', 'הפקת סרטון', '{"he":"הפקת סרטון","ar":"إنتاج فيديو","en":"Video production"}',
  '[{"title":"תסריט","offset_days":0},{"title":"אישור תסריט","offset_days":3,"after":0},{"title":"צילומים","offset_days":7,"after":1},{"title":"עריכה ראשונה","offset_days":11,"after":2},{"title":"תיקונים","offset_days":13,"after":3},{"title":"מסירה","offset_days":15,"after":4}]'),
 ('social_manager', 'חודש סושיאל', '{"he":"חודש סושיאל","ar":"شهر سوشيال","en":"Social media month"}',
  '[{"title":"לוח תוכן חודשי","offset_days":0},{"title":"אישור לוח מהלקוח","offset_days":2,"after":0},{"title":"הפקת פוסטים לשבועיים","offset_days":5,"after":1},{"title":"הפקת פוסטים לשבועיים נוספים","offset_days":15,"after":2},{"title":"דוח חודשי","offset_days":29,"after":3}]'),
 ('signage', 'שלט חזית', '{"he":"שלט חזית","ar":"لافتة واجهة","en":"Shop-front sign"}',
  '[{"title":"מדידה באתר","offset_days":0},{"title":"הדמיה ללקוח","offset_days":2,"after":0},{"title":"אישור הדמיה","offset_days":3,"after":1},{"title":"ייצור","offset_days":7,"after":2},{"title":"התקנה","offset_days":9,"after":3},{"title":"צילום אחרי התקנה","offset_days":9,"after":4}]'),
 ('events', 'הפקת אירוע', '{"he":"הפקת אירוע","ar":"إنتاج فعالية","en":"Event production"}',
  '[{"title":"בריף ותקציב","offset_days":0},{"title":"הזמנת ספקים","offset_days":5,"after":0},{"title":"לו״ז ריצה","offset_days":10,"after":1},{"title":"יום האירוע","offset_days":14,"after":2},{"title":"סיכום ותשלומים לספקים","offset_days":17,"after":3}]'),
 ('web_studio', 'אתר תדמית', '{"he":"אתר תדמית","ar":"موقع تعريفي","en":"Brand website"}',
  '[{"title":"מפת אתר ותוכן","offset_days":0},{"title":"עיצוב דף הבית","offset_days":5,"after":0},{"title":"אישור עיצוב","offset_days":7,"after":1},{"title":"פיתוח","offset_days":17,"after":2},{"title":"בדיקות ונגישות","offset_days":20,"after":3},{"title":"עלייה לאוויר","offset_days":21,"after":4}]'),
 ('digital_marketing', 'הקמת קמפיין ממומן', '{"he":"הקמת קמפיין ממומן","ar":"إطلاق حملة ممولة","en":"Paid campaign setup"}',
  '[{"title":"הגדרת יעדים ופיקסלים","offset_days":0},{"title":"קהלים ומודעות","offset_days":3,"after":0},{"title":"אישור מודעות","offset_days":4,"after":1},{"title":"עלייה לאוויר","offset_days":5,"after":2},{"title":"אופטימיזציה שבועית","offset_days":12,"after":3}]'),
 ('copywriting', 'טקסטים לאתר', '{"he":"טקסטים לאתר","ar":"نصوص للموقع","en":"Website copy"}',
  '[{"title":"שאלון ומחקר","offset_days":0},{"title":"טיוטה ראשונה","offset_days":4,"after":0},{"title":"משוב לקוח","offset_days":6,"after":1},{"title":"גרסה סופית","offset_days":8,"after":2}]'),
 ('promo_products', 'הזמנת מוצרי פרסום', '{"he":"הזמנת מוצרי פרסום","ar":"طلب منتجات دعائية","en":"Promo products order"}',
  '[{"title":"אישור דוגמה ולוגו","offset_days":0},{"title":"הזמנת מלאי","offset_days":1,"after":0},{"title":"מיתוג","offset_days":6,"after":1},{"title":"אריזה ומשלוח","offset_days":8,"after":2}]'),
 ('influencer', 'שיתוף פעולה', '{"he":"שיתוף פעולה","ar":"تعاون","en":"Brand collaboration"}',
  '[{"title":"בריף מהמותג","offset_days":0},{"title":"רעיון ותסריט","offset_days":2,"after":0},{"title":"אישור מותג","offset_days":4,"after":1},{"title":"צילום ועלייה","offset_days":7,"after":2},{"title":"דוח תוצאות","offset_days":14,"after":3}]'),
 ('outdoor_media', 'קמפיין חוצות', '{"he":"קמפיין חוצות","ar":"حملة طرق","en":"Outdoor campaign"}',
  '[{"title":"אישור אתרים ותאריכים","offset_days":0},{"title":"קבלת קבצי הדפסה","offset_days":3,"after":0},{"title":"הדפסה","offset_days":6,"after":1},{"title":"התקנה וצילום","offset_days":8,"after":2},{"title":"פירוק בסוף התקופה","offset_days":36,"after":3}]'),
 ('content_creator', 'סדרת תוכן', '{"he":"סדרת תוכן","ar":"سلسلة محتوى","en":"Content series"}',
  '[{"title":"רעיונות ותסריטים","offset_days":0},{"title":"צילום","offset_days":3,"after":0},{"title":"עריכה","offset_days":6,"after":1},{"title":"אישור ומסירה","offset_days":8,"after":2}]');

-- ---------------------------------------------------------------- attendance
create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  clock_in timestamptz not null default now(),
  clock_out timestamptz,
  note text check (note is null or char_length(note) <= 200),
  check (clock_out is null or clock_out > clock_in)
);
create unique index if not exists attendance_open on public.attendance(org_id, user_id) where clock_out is null;
create index if not exists attendance_org_day on public.attendance(org_id, clock_in desc);
alter table public.attendance enable row level security;
drop policy if exists attendance_read on public.attendance;
create policy attendance_read on public.attendance for select to authenticated
  using ((user_id = auth.uid() and public.is_org_member(org_id)) or public.has_org_permission(org_id, 'members.manage'));
grant select on public.attendance to authenticated;

create or replace function public.clock_in(p_org uuid, p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not public.is_org_member(p_org) then raise exception 'forbidden'; end if;
  if exists (select 1 from public.attendance where org_id = p_org and user_id = auth.uid() and clock_out is null) then raise exception 'already clocked in'; end if;
  insert into public.attendance(org_id, user_id, note) values (p_org, auth.uid(), nullif(trim(coalesce(p_note, '')), '')) returning id into v;
  return v;
end $$;
create or replace function public.clock_out(p_org uuid)
returns int language plpgsql security definer set search_path = public as $$
declare m int;
begin
  update public.attendance set clock_out = greatest(now(), clock_in + interval '1 second')
   where org_id = p_org and user_id = auth.uid() and clock_out is null
   returning (extract(epoch from (clock_out - clock_in)) / 60)::int into m;
  if m is null then raise exception 'not clocked in'; end if;
  return m;
end $$;
/** Minutes worked per person between two dates (open shifts count up to now). Managers only. */
create or replace function public.attendance_report(p_org uuid, p_from date, p_to date)
returns table(user_id uuid, full_name text, minutes int, shifts int, open_now boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_org_permission(p_org, 'members.manage') then raise exception 'forbidden'; end if;
  return query
  select m.user_id, coalesce(pr.full_name, pr.email::text),
         coalesce(sum(extract(epoch from (coalesce(a.clock_out, now()) - a.clock_in)) / 60), 0)::int,
         count(a.id)::int, bool_or(a.id is not null and a.clock_out is null)
    from public.memberships m join public.profiles pr on pr.id = m.user_id
    left join public.attendance a on a.org_id = m.org_id and a.user_id = m.user_id
      and (a.clock_in at time zone 'Asia/Jerusalem')::date between p_from and p_to
   where m.org_id = p_org
   group by m.user_id, pr.full_name, pr.email
   order by 3 desc, 2;
end $$;
grant execute on function public.clock_in(uuid, text), public.clock_out(uuid), public.attendance_report(uuid, date, date) to authenticated;

revoke execute on function public.tasks_dependency_guard(), public.task_templates_guard() from public, anon, authenticated;

select public.mfa_gate_all();
