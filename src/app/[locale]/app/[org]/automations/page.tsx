import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { OpsForm } from "@/components/ops/ops-form";
import { saveAutomation } from "@/lib/actions/ops";
import { hasOpsSuite } from "@/lib/data/features";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

const RECIPES = [
  { key: "task_due", days: 1 }, { key: "invoice_overdue", days: 7 }, { key: "deal_idle", days: 14 },
  { key: "new_order_task", days: null }, { key: "rights_expiring", days: 30 }, { key: "approval_waiting", days: 2 },
] as const;

/** Automations: ready-made rules a business turns on and tunes; the daily run (and new orders) carry them out. */
export default async function Automations({ params }: { params: Promise<{ locale: Locale; org: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  if (!(await hasOpsSuite())) notFound();
  const t = await getTranslations("opsSuite");
  const format = await getFormatter();
  const manage = can("org.manage");
  const supabase = await createClient();
  const [{ data: rows }, { data: runs }] = await Promise.all([
    supabase.from("org_automations").select("recipe,enabled,days").eq("org_id", ws.id),
    supabase.from("automation_runs").select("recipe,created_at").eq("org_id", ws.id).order("created_at", { ascending: false }).limit(200),
  ]);
  const set = new Map((rows ?? []).map((r) => [r.recipe as string, r as { recipe: string; enabled: boolean; days: number }]));
  const last = new Map<string, { at: string; n: number }>();
  for (const r of runs ?? []) { const x = last.get(r.recipe) ?? { at: r.created_at, n: 0 }; x.n++; last.set(r.recipe, x); }
  return (
    <div className="mx-auto max-w-4xl" data-testid="automations">
      <h1 className="text-3xl font-extrabold">{t("autoTitle")}</h1>
      <p className="mt-2 max-w-[62ch] text-ink-soft">{t("autoLead")}</p>
      <ul className="mt-6 grid gap-3">
        {RECIPES.map((r) => {
          const cur = set.get(r.key); const on = cur?.enabled ?? false; const l = last.get(r.key);
          return (
            <li key={r.key} className="rounded-[20px] p-5 ring-1 ring-line" data-recipe={r.key} data-on={on ? "1" : "0"}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0"><h2 className="text-lg font-bold">{t(`r_${r.key}`)}</h2><p className="text-ink-soft">{t(`rd_${r.key}`)}</p></div>
                <span className={`rounded-full px-3 py-1 text-sm font-bold ${on ? "bg-ok/10 text-ok" : "bg-mist"}`}>{on ? t("on") : t("off")}</span>
              </div>
              {l && <p className="mt-2 text-sm text-ink-soft">{t("lastRuns", { n: l.n, date: format.dateTime(new Date(l.at), { day: "numeric", month: "short" }) })}</p>}
              {manage && (
                <div className="mt-3">
                  <OpsForm action={saveAutomation} submit={t("save")} className="flex flex-wrap items-end gap-3">
                    <input type="hidden" name="org" value={ws.id} /><input type="hidden" name="recipe" value={r.key} />
                    <label className="flex h-11 items-center gap-2 font-semibold"><input type="checkbox" name="enabled" defaultChecked={on} className="size-5" />{t("active")}</label>
                    {r.days !== null ? (
                      <label className="grid gap-1 text-sm font-semibold">{t(`days_${r.key}`)}
                        <input name="days" type="number" min={1} max={90} defaultValue={cur?.days ?? r.days} className="h-11 w-24 rounded-[12px] border border-line bg-paper px-3" dir="ltr" /></label>
                    ) : <input type="hidden" name="days" value="1" />}
                  </OpsForm>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {!manage && <p className="mt-4 text-sm text-ink-soft">{t("autoReadOnly")}</p>}
    </div>
  );
}
