import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { MsForm } from "@/components/milestones/ms-form";
import { milestoneAction, saveMilestone } from "@/lib/actions/milestones";
import { shekelFmt } from "@/lib/domain/documents";
import { createClient } from "@/lib/supabase/server";

type M = { id: string; title: string; due_date: string | null; amount: number; status: "planned" | "done" | "billed" | "paid"; document_id: string | null };
const TONE = { planned: "bg-mist", done: "bg-tunnel-tint text-tunnel", billed: "bg-warn/15 text-warn", paid: "bg-ok/15 text-ok" } as const;

/** Milestones of a project: what's planned, done, billed and paid — billing opens a payment document in collection. */
export async function ProjectMilestones({ projectId, slug, manage, bill, work }: { projectId: string; slug: string; manage: boolean; bill: boolean; work: boolean }) {
  const supabase = await createClient();
  const [{ data }, { data: sum }] = await Promise.all([
    supabase.from("project_milestones").select("id,title,due_date,amount,status,document_id").eq("project_id", projectId).order("sort").order("due_date"),
    supabase.rpc("milestones_summary", { p_project: projectId }),
  ]);
  const rows = (data ?? []) as M[];
  const s = (sum ?? { total: 0, billed: 0, paid: 0 }) as { total: number; billed: number; paid: number };
  const t = await getTranslations("milestones");
  const format = await getFormatter();
  const locale = await getLocale();
  const today = new Date().toISOString().slice(0, 10);
  const input = "h-10 rounded-[10px] border border-line bg-paper px-3";
  return (
    <section aria-labelledby="ms" className="mt-12" data-testid="milestones">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="ms" className="text-2xl font-extrabold">{t("title")}</h2>
          <p className="mt-1 text-sm text-ink-soft">{t("lead")}</p>
        </div>
        {rows.length > 0 && (
          <dl className="flex flex-wrap gap-4 text-sm" data-testid="ms-summary">
            <div><dt className="text-ink-soft">{t("total")}</dt><dd className="font-bold" dir="ltr">{shekelFmt(s.total, locale)}</dd></div>
            <div><dt className="text-ink-soft">{t("billed")}</dt><dd className="font-bold" dir="ltr">{shekelFmt(s.billed, locale)}</dd></div>
            <div><dt className="text-ink-soft">{t("paid")}</dt><dd className="font-bold text-ok" dir="ltr">{shekelFmt(s.paid, locale)}</dd></div>
          </dl>
        )}
      </div>
      {rows.length === 0 && <p className="mt-4 text-ink-soft">{t("empty")}</p>}
      {rows.length > 0 && (
        <ol className="mt-4 grid gap-2">
          {rows.map((m, i) => {
            const late = m.due_date && m.due_date < today && (m.status === "planned" || m.status === "done");
            return (
              <li key={m.id} data-milestone={m.title} data-status={m.status} className="grid gap-3 rounded-[16px] bg-sheet p-4 ring-1 ring-line sm:grid-cols-[2rem_minmax(0,1fr)_auto] sm:items-center">
                <span className="hidden size-8 place-items-center rounded-full bg-ink text-sm font-bold text-paper sm:grid" aria-hidden>{i + 1}</span>
                <div className="min-w-0">
                  <p className="font-bold [overflow-wrap:anywhere]">{m.title}</p>
                  <p className="text-sm text-ink-soft">
                    <span dir="ltr">{shekelFmt(m.amount, locale)}</span> {t("beforeVat")}
                    {m.due_date && <> · <span className={late ? "font-semibold text-bad" : ""}>{t("due", { date: format.dateTime(new Date(m.due_date), { dateStyle: "medium" }) })}</span></>}
                    {m.document_id && <> · <Link href={`/app/${slug}/documents/${m.document_id}`} className="font-semibold text-tunnel underline">{t("document")}</Link></>}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-3 py-1 text-sm font-bold ${TONE[m.status]}`}>{t(`st_${m.status}`)}</span>
                  {m.status === "planned" && work && <MsForm action={milestoneAction} submit={t("markDone")} className="flex items-center gap-2"><input type="hidden" name="id" value={m.id} /><input type="hidden" name="action" value="done" /></MsForm>}
                  {m.status === "done" && work && <MsForm action={milestoneAction} submit={t("undo")} variant="ghost" className="flex items-center gap-2"><input type="hidden" name="id" value={m.id} /><input type="hidden" name="action" value="undo" /></MsForm>}
                  {(m.status === "planned" || m.status === "done") && bill && m.amount > 0 && <MsForm action={milestoneAction} submit={t("bill")} variant="primary" className="flex items-center gap-2"><input type="hidden" name="id" value={m.id} /><input type="hidden" name="action" value="bill" /></MsForm>}
                  {(m.status === "planned" || m.status === "done") && manage && <MsForm action={milestoneAction} submit={t("delete")} variant="ghost" className="flex items-center gap-2"><input type="hidden" name="id" value={m.id} /><input type="hidden" name="action" value="delete" /></MsForm>}
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {manage && (
        <details className="mt-4 rounded-[16px] p-4 ring-1 ring-line" data-testid="ms-add">
          <summary className="cursor-pointer font-bold text-tunnel">+ {t("add")}</summary>
          <div className="mt-3"><MsForm action={saveMilestone} submit={t("addSubmit")} variant="primary" className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end [&>*]:min-w-0">
            <input type="hidden" name="project" value={projectId} />
            <label className="grid gap-1 text-sm font-semibold">{t("msTitle")}<input name="title" required minLength={2} maxLength={120} className={input} /></label>
            <label className="grid gap-1 text-sm font-semibold">{t("amount")}<input name="amount" type="number" min={0} step="0.01" dir="ltr" className={input} /></label>
            <label className="grid gap-1 text-sm font-semibold">{t("dueDate")}<input name="due" type="date" className={input} /></label>
          </MsForm></div>
        </details>
      )}
    </section>
  );
}
