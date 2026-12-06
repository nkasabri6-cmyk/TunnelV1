import { israelToday } from "@/lib/domain/dates";
import { getFormatter, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { deleteTask, moveTask } from "@/lib/actions/biz";
import { TASK_COLUMNS } from "@/lib/data/biz";

export type TaskRow = {
  id: string; title: string; status: (typeof TASK_COLUMNS)[number]; priority: string; due_date: string | null;
  assignee_id: string | null; project_id: string | null; description: string | null; depends_on?: string | null;
};

const prioTone: Record<string, string> = { urgent: "bg-bad text-paper", high: "bg-warn/15 text-warn", normal: "", low: "" };

/** A task with explicit move controls (no drag-only interaction: works by keyboard and on touch). */
export async function TaskCard({ task, assignee, project, canMove, canDelete, blockedBy }: {
  task: TaskRow; assignee?: string; blockedBy?: string; project?: { href: string; title: string }; canMove: boolean; canDelete: boolean;
}) {
  const t = await getTranslations("biz");
  const tt = await getTranslations("teamOps");
  const format = await getFormatter();
  const i = TASK_COLUMNS.indexOf(task.status);
  const overdue = task.due_date && task.status !== "done" && task.due_date < israelToday();
  const step = (to: number, label: string, glyph: string) => (
    <form action={moveTask}>
      <input type="hidden" name="id" value={task.id} /><input type="hidden" name="status" value={TASK_COLUMNS[to]} />
      <button aria-label={`${label}: ${t(`tstatus_${TASK_COLUMNS[to]}`)}`} title={t(`tstatus_${TASK_COLUMNS[to]}`)}
        className="grid size-8 place-items-center rounded-full text-tunnel hover:bg-tunnel-tint"><span aria-hidden className="rtl:-scale-x-100">{glyph}</span></button>
    </form>
  );
  return (
    <article className={`rounded-[14px] border bg-paper p-3 ${task.status === "done" ? "border-line opacity-70" : "border-line"}`}>
      <div className="flex items-start justify-between gap-2">
        <h3 className={`font-bold leading-snug ${task.status === "done" ? "line-through decoration-ink-soft/60" : ""}`}>{task.title}</h3>
        {prioTone[task.priority] && <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${prioTone[task.priority]}`}>{t(`prio_${task.priority}`)}</span>}
      </div>
      {task.description && <p className="mt-1 line-clamp-3 text-sm text-ink-soft">{task.description}</p>}
      {blockedBy && <p className="mt-1 text-sm font-semibold text-[#351E28]" data-testid="blocked">{tt("waitingFor", { title: blockedBy })}</p>}
      <p className="mt-2 flex flex-wrap gap-x-3 text-sm text-ink-soft">
        {project && <Link href={project.href} className="font-semibold text-tunnel hover:underline">{project.title}</Link>}
        <span>{assignee ?? t("unassigned")}</span>
        {task.due_date && <span className={overdue ? "font-bold text-bad" : ""}>{format.dateTime(new Date(task.due_date), { day: "numeric", month: "short" })}</span>}
      </p>
      {(canMove || canDelete) && (
        <div className="mt-2 flex items-center gap-1 border-t border-line pt-2">
          {canMove && i > 0 && step(i - 1, t("moveBack"), "←")}
          {canMove && i < TASK_COLUMNS.length - 1 && !(blockedBy && TASK_COLUMNS[i + 1] === "done") && step(i + 1, t("moveForward"), "→")}
          {canDelete && (
            <form action={deleteTask} className="ms-auto">
              <input type="hidden" name="id" value={task.id} />
              <button className="rounded-full px-2 py-1 text-sm text-bad hover:bg-bad/8">{t("delete")}</button>
            </form>
          )}
        </div>
      )}
    </article>
  );
}
