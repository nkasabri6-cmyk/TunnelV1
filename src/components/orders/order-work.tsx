import { getFormatter, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { AddStepForm, AssignForm, StartWorkForm } from "@/components/orders/order-work-forms";
import { getMembers } from "@/lib/data/biz";
import { workSteps } from "@/lib/domain/work-steps";
import { createClient } from "@/lib/supabase/server";

type Step = { id: string; title: string; status: string; assignee_id: string | null; due_date: string | null };

/** Business side of an order: open work (project + steps), assign steps to the team, follow progress. */
export async function OrderWork({ ws, order, locale, canManage }: {
  ws: { id: string; slug: string; business_types: string[] }; order: { id: string; status: string }; locale: string; canManage: boolean;
}) {
  const [t, tb, format] = await Promise.all([getTranslations("work"), getTranslations("biz"), getFormatter()]);
  const supabase = await createClient();
  const { data: project } = await supabase.from("projects").select("id,title,manager_id").eq("org_id", ws.id).eq("order_id", order.id).order("created_at").limit(1).maybeSingle();
  const open = !["pending_vendor", "declined", "cancelled"].includes(order.status);
  if (!project) {
    if (!canManage || !open || order.status === "completed") return null;
    // only offer the button where the database supports it (M21); never show an action that cannot work
    const { error: missing } = await supabase.rpc("order_progress", { p_order: order.id });
    if (missing) return null;
    return (
      <section aria-labelledby="work" className="rounded-[20px] bg-paper p-5 ring-1 ring-line">
        <h2 id="work" className="text-xl font-extrabold">{t("title")}</h2>
        <p className="mt-1 text-ink-soft">{t("intro")}</p>
        <div className="mt-4"><StartWorkForm order={order.id} steps={workSteps(ws.business_types, locale)} /></div>
      </section>
    );
  }
  const [{ data: steps }, members] = await Promise.all([
    supabase.from("tasks").select("id,title,status,assignee_id,due_date").eq("project_id", project.id).order("sort").returns<Step[]>(),
    getMembers(ws.id),
  ]);
  const list = steps ?? [];
  const done = list.filter((s) => s.status === "done").length;
  const name = new Map(members.map((m) => [m.id, m.name]));
  const pct = list.length ? Math.round((100 * done) / list.length) : 0;
  return (
    <section aria-labelledby="work" className="rounded-[20px] bg-paper p-5 ring-1 ring-line">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="work" className="text-xl font-extrabold">{t("title")}</h2>
        <Link href={`/app/${ws.slug}/projects/${project.id}`} className="text-sm font-semibold text-tunnel hover:underline">{t("openProject")}</Link>
      </div>
      <p className="mt-2 text-sm font-semibold">{t("progress", { done, total: list.length })}</p>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={t("progress", { done, total: list.length })}>
        <div className="h-full rounded-full bg-tunnel" style={{ width: `${pct}%` }} />
      </div>
      <ol className="mt-4 grid gap-3">
        {list.map((s, i) => (
          <li key={s.id} className={`rounded-[14px] p-3 ring-1 ring-line ${s.status === "done" ? "bg-canvas" : ""}`}>
            <p className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-bold tabular-nums text-ink-soft">{i + 1}.</span>
              <span className={`font-bold ${s.status === "done" ? "line-through decoration-ink-soft/60" : ""}`}>{s.title}</span>
              <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${s.status === "done" ? "bg-ok/10 text-ok" : s.status === "todo" ? "bg-canvas text-ink-soft" : "bg-tunnel-tint text-tunnel"}`}>{tb(`tstatus_${s.status}`)}</span>
            </p>
            {canManage && s.status !== "done" ? (
              <div className="mt-2"><AssignForm id={s.id} title={s.title} assignee={s.assignee_id} due={s.due_date} members={members.map((m) => ({ id: m.id, label: m.name }))} /></div>
            ) : (
              <p className="mt-1 text-sm text-ink-soft">{s.assignee_id ? name.get(s.assignee_id) : t("unassigned")}{s.due_date ? ` · ${format.dateTime(new Date(s.due_date), { day: "numeric", month: "short" })}` : ""}</p>
            )}
          </li>
        ))}
      </ol>
      {canManage && <div className="mt-4"><AddStepForm org={ws.id} project={project.id} /></div>}
    </section>
  );
}
