import { getFormatter, getTranslations } from "next-intl/server";
import { OpsForm } from "@/components/ops/ops-form";
import { deleteBudgetLine, saveBudgetLine } from "@/lib/actions/ops";
import { createClient } from "@/lib/supabase/server";

type Row = { line_id: string | null; category: string; label: string | null; planned: number; actual: number };
const CATS = ["crew", "equipment", "location", "set", "media", "printing", "suppliers", "subcontractors", "travel", "talent", "software", "other"] as const;
const field = "h-11 w-full rounded-[12px] border border-line bg-paper px-3";

/** Project budget: planned lines (crew, equipment, set, media…) against the expenses recorded on the project. */
export async function ProjectBudget({ orgId, projectId, manage }: { orgId: string; projectId: string; manage: boolean }) {
  const t = await getTranslations("opsSuite");
  const format = await getFormatter();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("project_budget", { p_project: projectId });
  if (error) return null;
  const rows = (data ?? []) as Row[];
  const money = (a: number) => <span dir="ltr">{format.number(a / 100, { style: "currency", currency: "ILS", maximumFractionDigits: 0 })}</span>;
  const planned = rows.reduce((a, r) => a + r.planned, 0); const actual = rows.reduce((a, r) => a + r.actual, 0);
  return (
    <section aria-labelledby="budget" className="mt-12" data-testid="project-budget">
      <h2 id="budget" className="text-xl font-extrabold">{t("budgetTitle")}</h2>
      <p className="mt-1 max-w-[62ch] text-sm text-ink-soft">{t("budgetLead")}</p>
      {rows.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[30rem] text-sm">
            <thead><tr className="text-ink-soft"><th className="py-1 text-start font-semibold">{t("bLine")}</th><th className="text-start font-semibold">{t("bPlanned")}</th><th className="text-start font-semibold">{t("bActual")}</th><th className="text-start font-semibold">{t("bLeft")}</th><th /></tr></thead>
            <tbody className="divide-y divide-line">
              {rows.map((r, i) => (
                <tr key={r.line_id ?? `x${i}`} data-budget={r.label ?? r.category} data-over={r.actual > r.planned ? "1" : "0"}>
                  <td className="py-2"><span className="font-semibold">{r.label ?? t("bUnplanned")}</span> <span className="text-ink-soft">· {t(`bc_${r.category}`)}</span></td>
                  <td>{money(r.planned)}</td><td>{money(r.actual)}</td>
                  <td className={r.actual > r.planned ? "font-bold text-wine" : ""}>{money(r.planned - r.actual)}</td>
                  <td>{manage && r.line_id && <OpsForm action={deleteBudgetLine} submit={t("delete")} variant="quiet" className="flex"><input type="hidden" name="id" value={r.line_id} /></OpsForm>}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr className="font-extrabold"><td className="py-2">{t("bTotal")}</td><td data-total-planned={planned}>{money(planned)}</td><td data-total-actual={actual}>{money(actual)}</td><td className={actual > planned ? "text-wine" : ""}>{money(planned - actual)}</td><td /></tr></tfoot>
          </table>
        </div>
      )}
      {manage && (
        <div className="mt-4 rounded-[20px] p-4 ring-1 ring-line">
          <OpsForm action={saveBudgetLine} submit={t("bAdd")} testid="budget-form" className="grid gap-3">
            <input type="hidden" name="org" value={orgId} /><input type="hidden" name="project" value={projectId} />
            <div className="grid gap-3 sm:grid-cols-[12rem_minmax(0,1fr)_9rem] [&>*]:min-w-0">
              <label className="grid gap-1 text-sm font-semibold">{t("bCategory")}<select name="category" className={field}>{CATS.map((c) => <option key={c} value={c}>{t(`bc_${c}`)}</option>)}</select></label>
              <label className="grid gap-1 text-sm font-semibold">{t("bLine")}<input name="label" required minLength={2} maxLength={120} placeholder={t("bLineHint")} className={field} /></label>
              <label className="grid gap-1 text-sm font-semibold">{t("bPlanned")} (₪)<input name="planned" type="number" min={0} step="1" required inputMode="numeric" dir="ltr" className={field} /></label>
            </div>
          </OpsForm>
        </div>
      )}
    </section>
  );
}
