import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { TaskForm, TimeForm } from "@/components/biz/forms";
import { TaskCard, type TaskRow } from "@/components/biz/task-card";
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
  let q = supabase.from("tasks").select("id,title,status,priority,due_date,assignee_id,project_id,description").eq("org_id", ws.id)
    .order("due_date", { ascending: true, nullsFirst: false }).limit(400);
  q = view === "mine" ? q.eq("assignee_id", profile.id) : q;
  const since = new Date(Date.now() - 14 * 864e5).toISOString();
  q = q.or(`status.neq.done,completed_at.gte.${since}`);
  const [{ data }, members, projects] = await Promise.all([q, getMembers(ws.id), getProjectOptions(ws.id)]);
  const tasks = (data ?? []) as TaskRow[];
  const name = new Map(members.map((m) => [m.id, m.name]));
  const ptitle = new Map(projects.map((p) => [p.id, p.title]));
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
                  <TaskCard key={task.id} task={task} assignee={view === "team" && task.assignee_id ? name.get(task.assignee_id) : view === "mine" ? name.get(profile.id) : undefined}
                    project={task.project_id && ptitle.has(task.project_id) ? { href: `${base}/projects/${task.project_id}`, title: ptitle.get(task.project_id)! } : undefined}
                    canMove={manage || task.assignee_id === profile.id} canDelete={manage} />
                ))}
              </div>
            </section>
          );
        })}
      </div>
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
