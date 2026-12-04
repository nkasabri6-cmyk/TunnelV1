import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { FinanceNav } from "@/components/finance/nav";
import { FinForm } from "@/components/finance/fin-form";
import { SelectField, TextField } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { postRecurring, saveRecurring, toggleRecurring } from "@/lib/actions/finance-center";
import { FINANCE_CATEGORIES, contactLabel, getContactOptions } from "@/lib/data/biz";
import { hasFinanceCenter } from "@/lib/data/features";
import { israelToday } from "@/lib/domain/dates";
import { shekelFmt } from "@/lib/domain/documents";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Item = { id: string; kind: "income" | "expense"; title: string; amount: number; vat_rate: number; category: string; every: "month" | "quarter" | "year";
  next_date: string; end_date: string | null; is_subscription: boolean; is_media: boolean; issue_document: boolean; active: boolean; contacts: { name: string } | null };
const PER_MONTH = { month: 1, quarter: 1 / 3, year: 1 / 12 } as const;

export default async function RecurringPage({ params }: { params: Promise<{ locale: Locale; org: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  const t = await getTranslations("fin");
  const tb = await getTranslations("biz");
  const format = await getFormatter();
  if (!(await hasFinanceCenter())) notFound();
  if (!can("finance.view")) return <Notice tone="warn">{t("noAccess")}</Notice>;
  const supabase = await createClient();
  const [items, contacts] = await Promise.all([
    supabase.from("recurring_items").select("id,kind,title,amount,vat_rate,category,every,next_date,end_date,is_subscription,is_media,issue_document,active,contacts(name)")
      .eq("org_id", ws.id).order("active", { ascending: false }).order("next_date"),
    can("clients.view") ? getContactOptions(ws.id) : Promise.resolve([]),
  ]);
  const rows = (items.data ?? []) as unknown as Item[];
  const today = israelToday();
  const money = (a: number) => shekelFmt(a, locale);
  const day = (d: string) => format.dateTime(new Date(d), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const monthly = (k: "income" | "expense") => Math.round(rows.filter((r) => r.active && r.kind === k && !r.is_media).reduce((s, r) => s + r.amount * PER_MONTH[r.every], 0));
  const due = rows.filter((r) => r.active && r.next_date <= today && (!r.end_date || r.next_date <= r.end_date)).length;
  const manage = can("finance.manage");
  return (
    <div className="mx-auto max-w-7xl">
      <h1 className="display text-4xl text-tunnel [overflow-wrap:anywhere] sm:text-5xl">{t("recurringTitle")}</h1>
      <p className="mt-3 max-w-[70ch] text-ink-soft">{t("recurringIntro")}</p>
      <FinanceNav slug={ws.slug} active="recurring" />

      <section className="mt-8 grid gap-4 sm:grid-cols-3 [&>*]:min-w-0">
        <div className="rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line"><p className="text-sm text-ink-soft">{t("fixedIncome")}</p><p className="mt-1 text-2xl font-bold tabular-nums" data-testid="fixed-income">{money(monthly("income"))}</p></div>
        <div className="rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line"><p className="text-sm text-ink-soft">{t("fixedExpenses")}</p><p className="mt-1 text-2xl font-bold tabular-nums" data-testid="fixed-expenses">{money(monthly("expense"))}</p></div>
        <div className="rounded-[var(--radius-panel)] bg-tunnel p-5 text-paper">
          <p className="text-paper/75">{due ? t("dueToPost", { n: due }) : t("nothingToPost")}</p>
          {manage && due > 0 && (
            <FinForm action={postRecurring} submit={t("postNow")} variant="quiet" size="sm" className="mt-3 grid gap-2 [&_[role=status]]:text-paper" testId="post-recurring">
              <input type="hidden" name="org" value={ws.id} />
            </FinForm>
          )}
        </div>
      </section>

      <div className="mt-10 grid gap-12 lg:grid-cols-[1fr_24rem] [&>*]:min-w-0">
        <section aria-labelledby="ri">
          <h2 id="ri" className="text-2xl font-extrabold">{t("recurringList")}</h2>
          {rows.length === 0 ? <p className="mt-4 text-ink-soft">{t("noRecurring")}</p> : (
            <ul className="mt-4 divide-y divide-line border-y border-line" data-testid="recurring">
              {rows.map((r) => (
                <li key={r.id} className={`flex flex-wrap items-center justify-between gap-3 py-3 ${r.active ? "" : "opacity-60"}`} data-item={r.title}>
                  <div className="min-w-0">
                    <p className="font-semibold">{r.title}
                      {r.is_subscription && <span className="ms-2 rounded-full bg-ink/5 px-2 py-0.5 text-xs">{t("subscription")}</span>}
                      {r.issue_document && <span className="ms-2 rounded-full bg-sky px-2 py-0.5 text-xs text-tunnel">{t("issuesDocument")}</span>}
                      {r.is_media && <span className="ms-2 rounded-full bg-sky px-2 py-0.5 text-xs text-tunnel">{t("media")}</span>}
                    </p>
                    <p className="text-sm text-ink-soft">{[t(`every_${r.every}`), tb(`cat_${r.category}`), r.contacts?.name, r.active ? t("nextOn", { date: day(r.next_date) }) : t("paused")].filter(Boolean).join(" · ")}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={`font-bold tabular-nums ${r.kind === "income" ? "text-ok" : ""}`}>{r.kind === "income" ? "+" : "−"}{money(r.amount)}</span>
                    {manage && (
                      <FinForm action={toggleRecurring} submit={r.active ? t("pause") : t("resume")} variant="ghost" size="sm" className="flex items-center gap-2">
                        <input type="hidden" name="id" value={r.id} /><input type="hidden" name="active" value={String(!r.active)} />
                      </FinForm>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-sm text-ink-soft">{t("recurringNote")}</p>
        </section>
        {manage && (
          <aside aria-labelledby="nr">
            <h2 id="nr" className="text-2xl font-extrabold">{t("newRecurring")}</h2>
            <FinForm action={saveRecurring} submit={t("saveRecurring")} className="mt-4 grid gap-3" testId="recurring-form" reset>
              <input type="hidden" name="org" value={ws.id} />
              <SelectField name="kind" label={t("kind")} defaultValue="expense"><option value="expense">{t("k_expense")}</option><option value="income">{t("k_income")}</option></SelectField>
              <TextField name="title" label={t("recurringName")} required minLength={2} maxLength={120} />
              <div className="grid gap-3 sm:grid-cols-2 [&>*]:min-w-0">
                <TextField name="amount" label={t("amountBeforeVat")} inputMode="decimal" required />
                <SelectField name="every" label={t("every")} defaultValue="month">
                  {(["month", "quarter", "year"] as const).map((e) => <option key={e} value={e}>{t(`every_${e}`)}</option>)}
                </SelectField>
                <TextField name="next_date" type="date" label={t("firstDate")} defaultValue={today} required />
                <TextField name="end_date" type="date" label={t("endDate")} />
              </div>
              <SelectField name="category" label={t("category")} defaultValue="software">
                <optgroup label={t("k_income")}>{FINANCE_CATEGORIES.income.map((c) => <option key={`i${c}`} value={c}>{tb(`cat_${c}`)}</option>)}</optgroup>
                <optgroup label={t("k_expense")}>{FINANCE_CATEGORIES.expense.filter((c) => c !== "general").map((c) => <option key={`e${c}`} value={c}>{tb(`cat_${c}`)}</option>)}</optgroup>
              </SelectField>
              <SelectField name="contact" label={t("clientOrSupplier")} defaultValue=""><option value="">—</option>{contacts.map((c) => <option key={c.id} value={c.id}>{contactLabel(c)}</option>)}</SelectField>
              <label className="flex items-center gap-2"><input type="checkbox" name="no_vat" className="size-4 accent-tunnel" />{t("noVat")}</label>
              <label className="flex items-center gap-2"><input type="checkbox" name="is_subscription" className="size-4 accent-tunnel" />{t("isSubscription")}</label>
              <label className="flex items-start gap-2"><input type="checkbox" name="issue_document" className="mt-1 size-4 accent-tunnel" /><span>{t("issueDocument")}<span className="block text-sm text-ink-soft">{t("issueDocumentHint")}</span></span></label>
              <label className="flex items-start gap-2"><input type="checkbox" name="is_media" className="mt-1 size-4 accent-tunnel" /><span>{t("isMedia")}<span className="block text-sm text-ink-soft">{t("isMediaHint")}</span></span></label>
            </FinForm>
          </aside>
        )}
      </div>
    </div>
  );
}
