import { israelToday } from "@/lib/domain/dates";
import { getFormatter, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { moveTask } from "@/lib/actions/biz";
import { IconCheck, IconChevron, IconClock } from "@/components/ui/icons";
import { createClient } from "@/lib/supabase/server";
import { ClockCard } from "./clock-card";

type Task = { id: string; title: string; status: "todo" | "in_progress" | "review" | "done"; priority: string; due_date: string | null; project_id: string | null };

/** Employee home ("My day"): only the person's own work — no finance, settings, audit or module lists. */
export async function MyDay({ ws, profile, can }: {
  ws: { id: string; slug: string; name: string }; profile: { id: string; full_name: string | null }; can: (p: string) => boolean;
}) {
  const [t, tb, format] = await Promise.all([getTranslations("myday"), getTranslations("biz"), getFormatter()]);
  const supabase = await createClient();
  const today = israelToday();
  const base = `/app/${ws.slug}`;
  const [{ data: taskRows }, waiting, making] = await Promise.all([
    supabase.from("tasks").select("id,title,status,priority,due_date,project_id").eq("org_id", ws.id).eq("assignee_id", profile.id).neq("status", "done")
      .order("due_date", { ascending: true, nullsFirst: false }).returns<Task[]>(),
    can("orders.manage") ? supabase.from("orders").select("*", { count: "exact", head: true }).eq("vendor_org_id", ws.id).eq("status", "pending_vendor") : Promise.resolve({ count: null }),
    can("orders.view") ? supabase.from("orders").select("*", { count: "exact", head: true }).eq("vendor_org_id", ws.id).in("status", ["accepted", "in_production"]) : Promise.resolve({ count: null }),
  ]);
  const tasks = taskRows ?? [];
  const pids = [...new Set(tasks.map((x) => x.project_id).filter(Boolean))] as string[];
  const { data: projects } = pids.length ? await supabase.from("projects").select("id,title").in("id", pids) : { data: [] as { id: string; title: string }[] };
  const pname = new Map((projects ?? []).map((p) => [p.id, p.title]));
  const groups = [
    { key: "overdue", list: tasks.filter((x) => x.due_date && x.due_date < today) },
    { key: "today", list: tasks.filter((x) => x.due_date === today) },
    { key: "later", list: tasks.filter((x) => x.due_date && x.due_date > today) },
    { key: "noDate", list: tasks.filter((x) => !x.due_date) },
  ].filter((g) => g.list.length);
  const first = (profile.full_name ?? "").split(" ")[0];

  const move = (task: Task, to: Task["status"], label: string, primary = false) => (
    <form action={moveTask}>
      <input type="hidden" name="id" value={task.id} /><input type="hidden" name="status" value={to} />
      <button aria-label={`${label}: ${task.title}`}
        className={`inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-sm font-bold ${primary ? "bg-tunnel text-paper hover:bg-tunnel-deep" : "bg-paper ring-1 ring-line hover:ring-tunnel"}`}>
        {to === "done" && <IconCheck className="size-4" />}{label}
      </button>
    </form>
  );

  return (
    <div className="mx-auto max-w-3xl">
      <p className="text-ink-soft">{format.dateTime(new Date(), { weekday: "long", day: "numeric", month: "long" })} · {ws.name}</p>
      <h1 className="mt-1 text-[clamp(2rem,6vw,3rem)] font-black leading-tight">{first ? t("hello", { name: first }) : t("title")}</h1>
      <p className="mt-1 text-lg text-ink-soft">{tasks.length ? t("summary", { count: tasks.length }) : t("allDone")}</p>
      <div className="mt-5"><ClockCard orgId={ws.id} userId={profile.id} /></div>

      {(waiting.count != null || making.count != null) && (
        <ul className="mt-6 grid gap-3 sm:grid-cols-2">
          {waiting.count != null && (
            <li><Link href={`${base}/orders?tab=sales`} className="flex items-center justify-between gap-3 rounded-[20px] bg-wine p-5 text-paper hover:bg-wine-deep">
              <span><span className="block text-3xl font-black tabular-nums">{waiting.count}</span><span className="font-semibold">{t("ordersWaiting")}</span></span><IconChevron className="size-5" /></Link></li>
          )}
          {making.count != null && (
            <li><Link href={`${base}/orders?tab=sales`} className="flex items-center justify-between gap-3 rounded-[20px] bg-cream p-5 hover:bg-cream-deep">
              <span><span className="block text-3xl font-black tabular-nums">{making.count}</span><span className="font-semibold">{t("ordersMaking")}</span></span><IconChevron className="size-5" /></Link></li>
          )}
        </ul>
      )}

      {groups.map((g) => (
        <section key={g.key} aria-labelledby={`g-${g.key}`} className="mt-8">
          <h2 id={`g-${g.key}`} className={`flex items-center gap-2 text-lg font-extrabold ${g.key === "overdue" ? "text-bad" : ""}`}>
            {g.key !== "noDate" && <IconClock className="size-5" />}{t(g.key)} <span className="text-ink-soft">({g.list.length})</span>
          </h2>
          <ul className="mt-3 grid gap-3">
            {g.list.map((task) => (
              <li key={task.id} className="rounded-[20px] bg-paper p-4 shadow-[var(--shadow-card)] ring-1 ring-line">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h3 className="text-[1.05rem] font-bold">{task.title}</h3>
                  {task.priority === "urgent" || task.priority === "high"
                    ? <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${task.priority === "urgent" ? "bg-bad text-paper" : "bg-warn/15 text-warn"}`}>{tb(`prio_${task.priority}`)}</span> : null}
                </div>
                <p className="mt-1 flex flex-wrap gap-x-3 text-sm text-ink-soft">
                  <span>{tb(`tstatus_${task.status}`)}</span>
                  {task.due_date && <span className={g.key === "overdue" ? "font-bold text-bad" : ""}>{format.dateTime(new Date(task.due_date), { day: "numeric", month: "short" })}</span>}
                  {task.project_id && <Link href={`${base}/projects/${task.project_id}`} className="font-semibold text-tunnel hover:underline">{pname.get(task.project_id) ?? ""}</Link>}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {task.status === "todo" && move(task, "in_progress", t("start"))}
                  {move(task, "done", t("done"), true)}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <nav aria-label={t("more")} className="mt-10 grid gap-2 sm:grid-cols-2">
        <Link href={`${base}/tasks`} className="flex h-12 items-center justify-between rounded-[16px] px-4 font-semibold ring-1 ring-line hover:ring-tunnel">{t("allTasks")}<IconChevron className="size-4" /></Link>
        <Link href={`${base}/messages`} className="flex h-12 items-center justify-between rounded-[16px] px-4 font-semibold ring-1 ring-line hover:ring-tunnel">{t("messages")}<IconChevron className="size-4" /></Link>
      </nav>
    </div>
  );
}
