import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { FinanceNav } from "@/components/finance/nav";
import { FinForm } from "@/components/finance/fin-form";
import { SelectField, TextField } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { setBudget } from "@/lib/actions/finance-center";
import { FINANCE_CATEGORIES } from "@/lib/data/biz";
import { hasFinanceCenter } from "@/lib/data/features";
import { israelToday } from "@/lib/domain/dates";
import { shekelFmt } from "@/lib/domain/documents";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Row = { kind: "income" | "expense"; category: string; budget: number; actual: number };
const shift = (m: string, by: number) => { const [y, mo] = m.split("-").map(Number); return new Date(Date.UTC(y, mo - 1 + by, 1)).toISOString().slice(0, 7); };

export default async function BudgetPage({ params, searchParams }: { params: Promise<{ locale: Locale; org: string }>; searchParams: Promise<{ m?: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  const t = await getTranslations("fin");
  const tb = await getTranslations("biz");
  const format = await getFormatter();
  if (!(await hasFinanceCenter())) notFound();
  if (!can("finance.view")) return <Notice tone="warn">{t("noAccess")}</Notice>;
  const q = (await searchParams).m;
  const month = q && /^\d{4}-(0[1-9]|1[0-2])$/.test(q) ? q : israelToday().slice(0, 7);
  const supabase = await createClient();
  const rows = ((await supabase.rpc("budget_vs_actual", { p_org: ws.id, p_month: `${month}-01` })).data ?? []) as Row[];
  const money = (a: number) => shekelFmt(Number(a), locale);
  const label = format.dateTime(new Date(`${month}-01T00:00:00Z`), { month: "long", year: "numeric", timeZone: "UTC" });
  const base = `/app/${ws.slug}/finance/budget`;
  const totals = (k: "income" | "expense") => rows.filter((r) => r.kind === k).reduce((a, r) => ({ b: a.b + Number(r.budget), a: a.a + Number(r.actual) }), { b: 0, a: 0 });
  return (
    <div className="mx-auto max-w-7xl">
      <h1 className="display text-4xl text-tunnel [overflow-wrap:anywhere] sm:text-5xl">{t("budgetTitle")}</h1>
      <p className="mt-3 max-w-[70ch] text-ink-soft">{t("budgetIntro")}</p>
      <FinanceNav slug={ws.slug} active="budget" />
      <div className="mt-8 flex flex-wrap items-center gap-3">
        <Link href={`${base}?m=${shift(month, -1)}`} className="inline-flex h-9 items-center rounded-full px-3 ring-1 ring-line hover:bg-ink/5" aria-label={t("prevMonth")}>‹</Link>
        <h2 className="text-2xl font-extrabold" data-testid="budget-month">{label}</h2>
        <Link href={`${base}?m=${shift(month, 1)}`} className="inline-flex h-9 items-center rounded-full px-3 ring-1 ring-line hover:bg-ink/5" aria-label={t("nextMonth")}>›</Link>
      </div>
      <div className="mt-6 grid gap-12 lg:grid-cols-[1fr_22rem] [&>*]:min-w-0">
        <section>
          {(["expense", "income"] as const).map((k) => {
            const list = rows.filter((r) => r.kind === k);
            const tot = totals(k);
            return (
              <div key={k} className="mb-10">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-xl font-extrabold">{t(`k_${k}`)}</h3>
                  <p className="text-sm text-ink-soft tabular-nums">{t("actualOfBudget", { actual: money(tot.a), budget: money(tot.b) })}</p>
                </div>
                {list.length === 0 ? <p className="mt-3 text-ink-soft">{t("noBudgetRows")}</p> : (
                  <ul className="mt-3 grid gap-3" data-testid={`budget-${k}`}>
                    {list.map((r) => {
                      const pct = Number(r.budget) ? Math.round((Number(r.actual) / Number(r.budget)) * 100) : null;
                      const over = k === "expense" ? pct !== null && pct > 100 : pct !== null && pct < 100;
                      return (
                        <li key={r.category} className="rounded-[16px] bg-sheet p-4 ring-1 ring-line" data-category={r.category} data-pct={pct ?? ""}>
                          <div className="flex flex-wrap justify-between gap-2">
                            <span className="font-semibold">{tb(`cat_${r.category}`)}</span>
                            <span className="tabular-nums">{money(r.actual)} <span className="text-ink-soft">/ {Number(r.budget) ? money(r.budget) : t("noBudgetSet")}</span></span>
                          </div>
                          {pct !== null && (
                            <>
                              <div className="mt-2 h-2 rounded-full bg-line" role="img" aria-label={`${pct}%`}>
                                <div className={`h-full rounded-full ${over ? "bg-bad" : "bg-tunnel"}`} style={{ width: `${Math.min(pct, 100)}%` }} />
                              </div>
                              <p className={`mt-1 text-sm ${over ? "font-semibold text-bad" : "text-ink-soft"}`}>
                                {k === "expense" ? (pct > 100 ? t("overBy", { amount: money(Number(r.actual) - Number(r.budget)) }) : t("leftInBudget", { amount: money(Number(r.budget) - Number(r.actual)) }))
                                  : t("ofTarget", { pct })}
                              </p>
                            </>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
          <p className="text-sm text-ink-soft">{t("budgetNote")}</p>
        </section>
        {can("finance.manage") && (
          <aside>
            <h2 className="text-2xl font-extrabold">{t("setBudget")}</h2>
            <FinForm action={setBudget} submit={t("saveBudget")} className="mt-4 grid gap-3" testId="budget-form">
              <input type="hidden" name="org" value={ws.id} /><input type="hidden" name="month" value={month} />
              <SelectField name="kind" label={t("kind")} defaultValue="expense"><option value="expense">{t("k_expense")}</option><option value="income">{t("k_income")}</option></SelectField>
              <SelectField name="category" label={t("category")} defaultValue="advertising">
                <optgroup label={t("k_income")}>{FINANCE_CATEGORIES.income.map((c) => <option key={`i${c}`} value={c}>{tb(`cat_${c}`)}</option>)}</optgroup>
                <optgroup label={t("k_expense")}>{FINANCE_CATEGORIES.expense.filter((c) => c !== "general").map((c) => <option key={`e${c}`} value={c}>{tb(`cat_${c}`)}</option>)}</optgroup>
              </SelectField>
              <TextField name="amount" label={t("budgetAmount")} inputMode="decimal" required />
            </FinForm>
          </aside>
        )}
      </div>
    </div>
  );
}
