import { israelToday } from "@/lib/domain/dates";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { ProjectForm, TaskForm, TimeForm, type ProjectValues } from "@/components/biz/forms";
import { TaskCard, type TaskRow } from "@/components/biz/task-card";
import { ApplyTemplateForm } from "@/components/biz/team-structure";
import { FileList } from "@/components/files/file-list";
import { FileUploader } from "@/components/files/file-uploader";
import { buttonClass } from "@/components/ui/button";
import { Notice, StatusPill } from "@/components/ui/notice";
import { setProjectMember } from "@/lib/actions/biz";
import { TASK_COLUMNS, contactLabel, getContactOptions, getMembers } from "@/lib/data/biz";
import { minutesFmt, shekelFmt } from "@/lib/domain/documents";
import { requireWorkspace } from "@/lib/session";
import { openProjectChat } from "@/lib/actions/team-chat";
import { hasBudgets, hasMilestones, hasTeamChat } from "@/lib/data/features";
import { ProjectBudget } from "@/components/ops/project-budget";
import { ProjectMilestones } from "@/components/milestones/milestones";
import { createClient } from "@/lib/supabase/server";

export default async function ProjectPage({ params }: { params: Promise<{ locale: Locale; org: string; id: string }> }) {
  const { locale, org, id } = await params;
  setRequestLocale(locale);
  const { profile, ws, can } = await requireWorkspace(locale, org);
  const t = await getTranslations("biz");
  const tf = await getTranslations("files");
  const format = await getFormatter();
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const supabase = await createClient();
  const { data: p } = await supabase.from("projects").select("*, contacts(id,name,company)").eq("id", id).eq("org_id", ws.id).maybeSingle();
  if (!p) notFound(); // RLS: only managers, members, and view_all roles see a project
  const manage = can("projects.manage");
  const [tasksRes, pm, time, members, clients, prof] = await Promise.all([
    supabase.from("tasks").select("id,title,status,priority,due_date,assignee_id,project_id,description,depends_on").eq("project_id", id).order("sort").order("created_at"),
    supabase.from("project_members").select("user_id").eq("project_id", id),
    supabase.from("time_entries").select("id,user_id,minutes,work_date,note").eq("project_id", id).order("work_date", { ascending: false }).limit(50),
    getMembers(ws.id),
    manage && can("clients.view") ? getContactOptions(ws.id, ["client", "lead"]) : Promise.resolve([]),
    can("finance.view") ? supabase.rpc("project_profitability", { p_org: ws.id }) : Promise.resolve({ data: null }),
  ]);
  const tasks = (tasksRes.data ?? []) as TaskRow[];
  const name = new Map(members.map((m) => [m.id, m.name]));
  const memberIds = new Set((pm.data ?? []).map((m) => m.user_id));
  const fin = (prof.data as { project_id: string; income: number; expenses: number; profit: number }[] | null)?.find((r) => r.project_id === id);
  const minutes = (time.data ?? []).reduce((s, e) => s + e.minutes, 0);
  const money = (a: number) => shekelFmt(a, locale);
  const base = `/app/${ws.slug}`;
  const doneCount = tasks.filter((x) => x.status === "done").length;
  const byTask = new Map(tasks.map((x) => [x.id, x]));
  const blocker = (x: TaskRow) => { const d = x.depends_on ? byTask.get(x.depends_on) : undefined; return d && d.status !== "done" ? d.title : undefined; };
  const { data: tpls } = manage ? await supabase.from("task_templates").select("id,name,name_i18n,org_id,business_type").or(`org_id.eq.${ws.id},org_id.is.null`) : { data: [] };
  const templates = ((tpls ?? []) as { id: string; name: string; name_i18n: Record<string, string> | null; org_id: string | null; business_type: string | null }[])
    .filter((x) => x.org_id || ws.business_types.includes(x.business_type as never))
    .map((x) => ({ id: x.id, name: x.name_i18n?.[locale] ?? x.name }));

  return (
    <div className="mx-auto max-w-7xl">
      <Link href={`${base}/projects`} className="text-sm font-semibold text-tunnel hover:underline">{t("backToProjects")}</Link>
      <header className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="display text-5xl text-tunnel">{p.title}</h1>
            <StatusPill status={p.status === "active" ? "pending" : p.status === "done" ? "approved" : "none"}>{t(`pstatus_${p.status}`)}</StatusPill>
          </div>
          <p className="mt-2 text-ink-soft">
            {p.contacts ? (can("clients.view") ? <Link href={`${base}/clients/${p.contacts.id}`} className="font-semibold text-tunnel hover:underline">{contactLabel(p.contacts)}</Link> : contactLabel(p.contacts)) : t("internalProject")}
            {p.manager_id && <> · {t("managedBy", { name: name.get(p.manager_id) ?? "—" })}</>}
            {p.due_date && <> · {t("dueOn", { date: format.dateTime(new Date(p.due_date), { dateStyle: "medium" }) })}</>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
        {(await hasTeamChat()) && (
          <form action={openProjectChat}><input type="hidden" name="project" value={p.id} /><input type="hidden" name="slug" value={ws.slug} />
            <button className={buttonClass("quiet", "sm")} data-testid="project-chat">{(await getTranslations("teamChat"))("projectChat")}</button></form>
        )}
        {can("orders.manage") && <Link href={`${base}/documents/new?kind=quote&project=${p.id}${p.client_id ? `&client=${p.client_id}` : ""}`} className={buttonClass("quiet", "sm")}>{t("newQuote")}</Link>}
        </div>
      </header>

      <dl className="mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-panel)] bg-line md:grid-cols-4">
        <Stat label={t("progress")} value={`${doneCount}/${tasks.length}`} />
        <Stat label={t("timeLogged")} value={minutesFmt(minutes)} />
        {p.budget != null && <Stat label={t("budget")} value={money(p.budget)} />}
        {fin && <Stat label={t("profit")} value={money(fin.profit)} tone={fin.profit < 0 ? "bad" : undefined} />}
      </dl>

      <section aria-labelledby="board" className="mt-10">
        <h2 id="board" className="text-2xl font-extrabold">{t("taskBoard")}</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {TASK_COLUMNS.map((col) => {
            const list = tasks.filter((x) => x.status === col);
            return (
              <section key={col} className="rounded-[var(--radius-panel)] bg-sheet p-3" aria-label={t(`tstatus_${col}`)}>
                <h3 className="flex justify-between px-1 pb-3 font-extrabold">{t(`tstatus_${col}`)}<span className="tabular-nums text-ink-soft">{list.length}</span></h3>
                <div className="grid gap-2">
                  {list.length === 0 && <p className="px-1 pb-2 text-sm text-ink-soft">{t("columnEmpty")}</p>}
                  {list.map((task) => (
                    <TaskCard key={task.id} task={task} blockedBy={blocker(task)} assignee={task.assignee_id ? name.get(task.assignee_id) : undefined}
                      canMove={manage || task.assignee_id === profile.id} canDelete={manage} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
        {manage && (
          <details className="mt-4 rounded-[var(--radius-panel)] border border-line p-4 open:bg-sheet">
            <summary className="cursor-pointer font-bold text-tunnel">+ {t("addTask")}</summary>
            {templates.length > 0 && <div className="mt-4"><ApplyTemplateForm project={p.id} templates={templates} today={israelToday()} /></div>}
            <div className="mt-4"><TaskForm orgId={ws.id} projectId={p.id} members={members.map((m) => ({ id: m.id, label: m.name }))} compact /></div>
          </details>
        )}
      </section>

      {(await hasBudgets()) && (can("projects.view_all") || can("finance.view") || can("projects.manage")) && <ProjectBudget orgId={ws.id} projectId={p.id} manage={can("projects.manage") || can("finance.manage")} />}
      {(await hasMilestones()) && <ProjectMilestones projectId={p.id} slug={ws.slug} manage={can("projects.manage")} bill={can("finance.manage") || can("orders.manage")} work={can("projects.manage") || can("projects.view")} />}

      <section aria-labelledby="project-files" className="mt-12">
        <h2 id="project-files" className="text-2xl font-extrabold">{tf("title")}</h2>
        <p className="mt-1 text-sm text-ink-soft">{tf("projectHint")}</p>
        <div className="mt-4 grid gap-5 lg:grid-cols-[1.2fr_1fr]">
          <FileList entityType="project" entityId={p.id} />
          <FileUploader target={{ orgId: ws.id, entityType: "project", entityId: p.id }} purposes={["general", "reference", "deliverable"]} />
        </div>
      </section>

      <div className="mt-12 grid gap-10 lg:grid-cols-2">
        <section aria-labelledby="team">
          <h2 id="team" className="text-2xl font-extrabold">{t("projectTeam")}</h2>
          <p className="mt-1 text-sm text-ink-soft">{t("projectTeamHint")}</p>
          <ul className="mt-4 divide-y divide-line border-y border-line">
            {members.map((m) => {
              const inProject = memberIds.has(m.id);
              if (!inProject && !manage) return null;
              return (
                <li key={m.id} className="flex items-center justify-between gap-3 py-3">
                  <span className={inProject ? "font-semibold" : "text-ink-soft"}>{m.name}{m.id === p.manager_id && <span className="ms-2 text-sm text-tunnel">{t("manager")}</span>}</span>
                  {manage && (
                    <form action={setProjectMember}>
                      <input type="hidden" name="project_id" value={p.id} /><input type="hidden" name="user_id" value={m.id} />
                      <input type="hidden" name="op" value={inProject ? "remove" : "add"} />
                      <button className={buttonClass(inProject ? "ghost" : "quiet", "sm")}>{inProject ? t("removeFromProject") : t("addToProject")}</button>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        <section aria-labelledby="time">
          <h2 id="time" className="text-2xl font-extrabold">{t("timeTitle")}</h2>
          <div className="mt-4"><TimeForm orgId={ws.id} projectId={p.id} /></div>
          {(time.data ?? []).length > 0 && (
            <ul className="mt-6 divide-y divide-line border-y border-line text-sm">
              {time.data!.map((e) => (
                <li key={e.id} className="grid grid-cols-[auto_1fr_auto] gap-3 py-2.5">
                  <span className="text-ink-soft">{format.dateTime(new Date(e.work_date), { day: "numeric", month: "short" })}</span>
                  <span>{name.get(e.user_id) ?? "—"}{e.note && <span className="text-ink-soft"> — {e.note}</span>}</span>
                  <span className="font-semibold tabular-nums">{minutesFmt(e.minutes)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {manage && (
        <details className="mt-12 rounded-[var(--radius-panel)] border border-line p-5 open:bg-sheet">
          <summary className="cursor-pointer text-lg font-extrabold">{t("editProject")}</summary>
          <div className="mt-5">
            <ProjectForm orgId={ws.id} orgSlug={ws.slug} value={p as ProjectValues} clients={clients.map((c) => ({ id: c.id, label: contactLabel(c) }))}
              members={members.map((m) => ({ id: m.id, label: m.name }))} />
          </div>
        </details>
      )}
      {!manage && !memberIds.has(profile.id) && p.manager_id !== profile.id && <div className="mt-6"><Notice>{t("viewOnly")}</Notice></div>}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "bad" }) {
  return (
    <div className="bg-sheet p-5">
      <dt className="text-sm text-ink-soft">{label}</dt>
      <dd className={`mt-1 text-2xl font-extrabold tabular-nums ${tone === "bad" ? "text-bad" : "text-ink"}`}>{value}</dd>
    </div>
  );
}
