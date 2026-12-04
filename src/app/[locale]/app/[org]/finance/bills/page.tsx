import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { FinanceNav } from "@/components/finance/nav";
import { FinForm } from "@/components/finance/fin-form";
import { SelectField, TextField } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { saveBill, setBillStatus } from "@/lib/actions/finance-center";
import { FINANCE_CATEGORIES, contactLabel, getContactOptions, getProjectOptions } from "@/lib/data/biz";
import { hasFinanceCenter } from "@/lib/data/features";
import { israelToday } from "@/lib/domain/dates";
import { shekelFmt } from "@/lib/domain/documents";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Bill = { id: string; description: string; reference: string | null; amount: number; vat: number; issue_date: string; due_date: string; status: "open" | "paid" | "cancelled";
  paid_on: string | null; method: string | null; category: string; is_media: boolean; contacts: { name: string } | null; projects: { title: string } | null };
const METHODS = ["bank_transfer", "credit_card", "bit", "cash", "check", "other"];

export default async function BillsPage({ params, searchParams }: { params: Promise<{ locale: Locale; org: string }>; searchParams: Promise<{ show?: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  const t = await getTranslations("fin");
  const tb = await getTranslations("biz");
  const format = await getFormatter();
  if (!(await hasFinanceCenter())) notFound();
  if (!can("finance.view")) return <Notice tone="warn">{t("noAccess")}</Notice>;
  const show = (await searchParams).show === "paid" ? "paid" : "open";
  const supabase = await createClient();
  const [bills, suppliers, projects] = await Promise.all([
    supabase.from("bills").select("id,description,reference,amount,vat,issue_date,due_date,status,paid_on,method,category,is_media,contacts(name),projects(title)")
      .eq("org_id", ws.id).in("status", show === "paid" ? ["paid", "cancelled"] : ["open"]).order(show === "paid" ? "paid_on" : "due_date", { ascending: show !== "paid" }).limit(200),
    can("clients.view") ? getContactOptions(ws.id, ["supplier", "subcontractor"]) : Promise.resolve([]),
    getProjectOptions(ws.id),
  ]);
  const rows = (bills.data ?? []) as unknown as Bill[];
  const today = israelToday();
  const money = (a: number) => shekelFmt(a, locale);
  const day = (d: string) => format.dateTime(new Date(d), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const openTotal = rows.filter((b) => b.status === "open").reduce((s, b) => s + b.amount + b.vat, 0);
  const manage = can("finance.manage");
  const tab = (on: boolean) => `inline-flex h-9 items-center rounded-full px-4 text-sm font-semibold ${on ? "bg-ink text-paper" : "hover:bg-ink/5"}`;
  return (
    <div className="mx-auto max-w-7xl">
      <h1 className="display text-4xl text-tunnel [overflow-wrap:anywhere] sm:text-5xl">{t("billsTitle")}</h1>
      <p className="mt-3 max-w-[70ch] text-ink-soft">{t("billsIntro")}</p>
      <FinanceNav slug={ws.slug} active="bills" />
      <div className="mt-10 grid gap-12 lg:grid-cols-[1fr_24rem] [&>*]:min-w-0">
        <section aria-labelledby="bl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="bl" className="text-2xl font-extrabold">{show === "open" ? t("openBills") : t("paidBills")}</h2>
            <nav className="flex gap-1">
              <a href="?show=open" className={tab(show === "open")}>{t("openBills")}</a>
              <a href="?show=paid" className={tab(show === "paid")}>{t("paidBills")}</a>
            </nav>
          </div>
          {show === "open" && rows.length > 0 && <p className="mt-2 text-ink-soft" data-testid="bills-open-total">{t("toPay", { amount: money(openTotal) })}</p>}
          {rows.length === 0 ? <p className="mt-6 text-ink-soft">{show === "open" ? t("noOpenBills") : t("noPaidBills")}</p> : (
            <ul className="mt-5 grid gap-3" data-testid="bills">
              {rows.map((b) => {
                const late = b.status === "open" && b.due_date < today;
                return (
                  <li key={b.id} className="rounded-[var(--radius-panel)] bg-sheet p-4 ring-1 ring-line" data-bill={b.description}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-bold">{b.description}{b.is_media && <span className="ms-2 rounded-full bg-sky px-2 py-0.5 text-xs font-semibold text-tunnel">{t("media")}</span>}</p>
                        <p className="text-sm text-ink-soft">
                          {[b.contacts?.name, b.reference && t("supplierRef", { ref: b.reference }), tb(`cat_${b.category}`), b.projects?.title].filter(Boolean).join(" · ")}
                        </p>
                      </div>
                      <div className="text-end">
                        <p className="text-xl font-extrabold tabular-nums">{money(b.amount + b.vat)}</p>
                        <p className={`text-sm ${late ? "font-semibold text-bad" : "text-ink-soft"}`}>
                          {b.status === "paid" ? t("paidOnDate", { date: day(b.paid_on!) }) : b.status === "cancelled" ? t("cancelled") : late ? t("lateSince", { date: day(b.due_date) }) : t("dueOn", { date: day(b.due_date) })}
                        </p>
                      </div>
                    </div>
                    {manage && (
                      <div className="mt-3 flex flex-wrap items-end gap-2">
                        {b.status === "open" ? (
                          <>
                            <FinForm action={setBillStatus} submit={t("markPaid")} size="sm" className="flex flex-wrap items-end gap-2" testId={`paybill-${b.id}`}>
                              <input type="hidden" name="id" value={b.id} /><input type="hidden" name="status" value="paid" />
                              <select name="method" aria-label={t("method")} defaultValue="bank_transfer" className="h-9 min-w-0 rounded-[var(--radius-field)] border border-line bg-paper px-2 text-sm">
                                {METHODS.map((m) => <option key={m} value={m}>{t(`m_${m}`)}</option>)}
                              </select>
                            </FinForm>
                            <FinForm action={setBillStatus} submit={t("cancelBill")} size="sm" variant="ghost" className="flex items-end gap-2">
                              <input type="hidden" name="id" value={b.id} /><input type="hidden" name="status" value="cancelled" />
                            </FinForm>
                          </>
                        ) : (
                          <FinForm action={setBillStatus} submit={t("reopen")} size="sm" variant="quiet" className="flex items-end gap-2">
                            <input type="hidden" name="id" value={b.id} /><input type="hidden" name="status" value="open" />
                          </FinForm>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        {manage && (
          <aside aria-labelledby="nb">
            <h2 id="nb" className="text-2xl font-extrabold">{t("newBill")}</h2>
            <FinForm action={saveBill} submit={t("saveBill")} className="mt-4 grid gap-3" testId="bill-form" reset>
              <input type="hidden" name="org" value={ws.id} />
              <TextField name="description" label={t("billDescription")} required minLength={2} maxLength={200} />
              <SelectField name="supplier" label={t("supplier")} defaultValue="">
                <option value="">—</option>{suppliers.map((c) => <option key={c.id} value={c.id}>{contactLabel(c)}</option>)}
              </SelectField>
              <div className="grid gap-3 sm:grid-cols-2 [&>*]:min-w-0">
                <TextField name="amount" label={t("amount")} inputMode="decimal" required />
                <TextField name="reference" label={t("supplierInvoice")} maxLength={80} />
                <TextField name="issue_date" type="date" label={t("issueDate")} defaultValue={today} required />
                <TextField name="due_date" type="date" label={t("dueDate")} defaultValue={today} required />
              </div>
              <label className="flex items-center gap-2"><input type="checkbox" name="vat_included" defaultChecked className="size-4 accent-tunnel" />{t("vatIncluded")}</label>
              <label className="flex items-center gap-2"><input type="checkbox" name="no_vat" className="size-4 accent-tunnel" />{t("noVat")}</label>
              <SelectField name="category" label={t("category")} defaultValue="suppliers">
                {FINANCE_CATEGORIES.expense.map((c) => <option key={c} value={c}>{tb(`cat_${c}`)}</option>)}
              </SelectField>
              <SelectField name="project" label={t("project")} defaultValue=""><option value="">—</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</SelectField>
              <label className="flex items-start gap-2"><input type="checkbox" name="is_media" className="mt-1 size-4 accent-tunnel" /><span>{t("isMedia")}<span className="block text-sm text-ink-soft">{t("isMediaHint")}</span></span></label>
            </FinForm>
          </aside>
        )}
      </div>
    </div>
  );
}
