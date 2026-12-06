import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { TaskForm, TimeForm } from "@/components/biz/forms";
import { TaskCard, type TaskRow } from "@/components/biz/task-card";
import { TemplateForm } from "@/components/biz/team-structure";
import { deleteTaskTemplate } from "@/lib/actions/team-structure";
import { TASK_COLUMNS, getMembers, getProjectOptions } from "@/lib/data/biz";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export default async function TasksPage({ params, searchParams }: { params: Promise<{ locale: Locale; org: string }>; searchParams: Promise<{ view?: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { profile, ws, can } = await requireWorkspace(locale, org);
  const t = await getTranslations("biz");
  const manage = can("projects.manage");
  const seeAll = can("projects.view_all") || manage;
  const view = (await searchParams).view === "team" && seeAll ? "team" : "mine";
  const supabase = await createClient();
  let q = supabase.from("tasks").select("id,title,status,priority,due_date,assignee_id,project_id,description,depends_on").eq("org_id", ws.id)
    .order("due_date", { ascending: true, nullsFirst: false }).limit(400);
  q = view === "mine" ? q.eq("assignee_id", profile.id) : q;
  const since = new Date(Date.now() - 14 * 864e5).toISOString();
  q = q.or(`status.neq.done,completed_at.gte.${since}`);
  const [{ data }, members, projects] = await Promise.all([q, getMembers(ws.id), getProjectOptions(ws.id)]);
  const tasks = (data ?? []) as TaskRow[];
  const name = new Map(members.map((m) => [m.id, m.name]));
  const ptitle = new Map(projects.map((p) => [p.id, p.title]));
  const depIds = [...new Set(tasks.map((x) => x.depends_on).filter((x): x is string => !!x))];
  const { data: deps } = depIds.length ? await supabase.from("tasks").select("id,title,status").in("id", depIds) : { data: [] };
  const depMap = new Map(((deps ?? []) as { id: string; title: string; status: string }[]).map((d) => [d.id, d]));
  const blocker = (x: TaskRow) => { const d = x.depends_on ? depMap.get(x.depends_on) : undefined; return d && d.status !== "done" ? d.title : undefined; };
  const to = await getTranslations("teamOps");
  const { data: tplRows } = manage ? await supabase.from("task_templates").select("id,name,name_i18n,org_id,business_type,steps").or(`org_id.eq.${ws.id},org_id.is.null`) : { data: [] };
  const tpls = ((tplRows ?? []) as { id: string; name: string; name_i18n: Record<string, string> | null; org_id: string | null; business_type: string | null; steps: unknown[] }[])
    .filter((x) => x.org_id || ws.business_types.includes(x.business_type as never));
  const tab = (on: boolean) => `inline-flex h-10 items-center rounded-full px-4 font-semibold ${on ? "bg-tunnel text-paper" : "hover:bg-ink/5"}`;
  const base = `/app/${ws.slug}`;

  return (
    <div className="mx-auto max-w-7xl">
      <h1 className="display text-5xl text-tunnel">{t("tasksTitle")}</h1>
      <p className="mt-3 max-w-[64ch] text-ink-soft">{t("tasksIntro")}</p>
      {seeAll && (
        <nav className="mt-6 flex gap-2">
          <Link href={`${base}/tasks`} className={tab(view === "mine")}>{t("myTasks")}</Link>
          <Link href={`${base}/tasks?view=team`} className={tab(view === "team")}>{t("teamTasks")}</Link>
        </nav>
      )}
      <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {TASK_COLUMNS.map((col) => {
          const list = tasks.filter((x) => x.status === col);
          return (
            <section key={col} className="rounded-[var(--radius-panel)] bg-sheet p-3" aria-label={t(`tstatus_${col}`)}>
              <h2 className="flex justify-between px-1 pb-3 font-extrabold">{t(`tstatus_${col}`)}<span className="tabular-nums text-ink-soft">{list.length}</span></h2>
              <div className="grid gap-2">
                {list.length === 0 && <p className="px-1 pb-2 text-sm text-ink-soft">{col === "todo" && view === "mine" ? t("noTasksMine") : t("columnEmpty")}</p>}
                {list.map((task) => (
                  <TaskCard key={task.id} task={task} blockedBy={blocker(task)} assignee={view === "team" && task.assignee_id ? name.get(task.assignee_id) : view === "mine" ? name.get(profile.id) : undefined}
                    project={task.project_id && ptitle.has(task.project_id) ? { href: `${base}/projects/${task.project_id}`, title: ptitle.get(task.project_id)! } : undefined}
                    canMove={manage || task.assignee_id === profile.id} canDelete={manage} />
                ))}
              </div>
            </section>
          );
        })}
      </div>
      {manage && (
        <section aria-labelledby="tpls" className="mt-12 grid gap-4" data-testid="templates">
          <div><h2 id="tpls" className="text-2xl font-extrabold">{to("tplTitle")}</h2><p className="mt-1 max-w-[70ch] text-ink-soft">{to("tplIntro")}</p></div>
          <ul className="grid gap-2 sm:grid-cols-2">
            {tpls.map((x) => (
              <li key={x.id} className="flex items-center justify-between gap-3 rounded-[16px] bg-paper px-4 py-3 ring-1 ring-line" data-template={x.name}>
                <span><span className="font-bold">{x.name_i18n?.[locale] ?? x.name}</span>
                  <span className="ms-2 text-sm text-ink-soft">{x.org_id ? to("tplOwn") : to("tplBuiltIn")} · {to("tplStepsCount", { n: x.steps.length })}</span></span>
                {x.org_id && <form action={deleteTaskTemplate}><input type="hidden" name="id" value={x.id} /><button className="text-sm font-semibold text-bad">{to("deptRemove")}</button></form>}
              </li>
            ))}
          </ul>
          <TemplateForm org={ws.id} />
        </section>
      )}
      <div className="mt-12 grid gap-10 lg:grid-cols-2">
        {manage && (
          <section aria-labelledby="new-task">
            <h2 id="new-task" className="text-2xl font-extrabold">{t("addTask")}</h2>
            <div className="mt-4"><TaskForm orgId={ws.id} projects={projects.map((p) => ({ id: p.id, label: p.title }))} members={members.map((m) => ({ id: m.id, label: m.name }))} /></div>
          </section>
        )}
        <section aria-labelledby="log">
          <h2 id="log" className="text-2xl font-extrabold">{t("logTime")}</h2>
          <p className="mt-1 text-sm text-ink-soft">{t("logTimeHint")}</p>
          <div className="mt-4"><TimeForm orgId={ws.id} projects={projects.map((p) => ({ id: p.id, label: p.title }))} /></div>
        </section>
      </div>
    </div>
  );
}
