import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { FinanceNav } from "@/components/finance/nav";
import { FinForm } from "@/components/finance/fin-form";
import { SelectField, TextField } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { recordPayment, remindPayment } from "@/lib/actions/finance-center";
import { hasFinanceCenter } from "@/lib/data/features";
import { israelToday } from "@/lib/domain/dates";
import { shekelFmt } from "@/lib/domain/documents";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Row = { id: string; number: number; client_id: string | null; client_name: string | null; client_email: boolean; issue_date: string; due_date: string | null;
  total: number; paid: number; balance: number; days_late: number; reminders: number; last_reminder: string | null };
const METHODS = ["bank_transfer", "credit_card", "bit", "cash", "check", "other"];
const BUCKETS = [["notDue", 0, 0], ["late30", 1, 30], ["late60", 31, 60], ["late90", 61, 100000]] as const;

export default async function ReceivablesPage({ params }: { params: Promise<{ locale: Locale; org: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  const t = await getTranslations("fin");
  const format = await getFormatter();
  if (!(await hasFinanceCenter())) notFound();
  if (!can("finance.view")) return <Notice tone="warn">{t("noAccess")}</Notice>;
  const supabase = await createClient();
  const rows = ((await supabase.rpc("receivables", { p_org: ws.id })).data ?? []) as Row[];
  const money = (a: number) => shekelFmt(Number(a), locale);
  const total = rows.reduce((s, r) => s + Number(r.balance), 0);
  const late = rows.filter((r) => r.days_late > 0).reduce((s, r) => s + Number(r.balance), 0);
  const today = israelToday();
  const day = (d: string) => format.dateTime(new Date(d), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const manage = can("finance.manage");
  return (
    <div className="mx-auto max-w-7xl">
      <h1 className="display text-4xl text-tunnel [overflow-wrap:anywhere] sm:text-5xl">{t("receivablesTitle")}</h1>
      <p className="mt-3 max-w-[70ch] text-ink-soft">{t("receivablesIntro")}</p>
      <FinanceNav slug={ws.slug} active="receivables" />

      <section className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-6 [&>*]:min-w-0" data-testid="receivables-summary">
        <div className="rounded-[var(--radius-panel)] bg-tunnel p-5 text-paper sm:col-span-2">
          <p className="text-paper/70">{t("outstanding")}</p>
          <p className="mt-1 text-4xl font-extrabold tabular-nums" data-total={total}>{money(total)}</p>
          <p className="mt-1 text-sm text-paper/80">{t("ofWhichLate", { amount: money(late) })}</p>
        </div>
        {BUCKETS.map(([k, from, to]) => {
          const sum = rows.filter((r) => r.days_late >= from && r.days_late <= to).reduce((s, r) => s + Number(r.balance), 0);
          return (
            <div key={k} className="rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line" data-bucket={k}>
              <p className="text-sm text-ink-soft">{t(`bucket_${k}`)}</p>
              <p className={`mt-1 text-xl font-bold tabular-nums ${k !== "notDue" && sum ? "text-bad" : ""}`}>{money(sum)}</p>
            </div>
          );
        })}
      </section>

      {rows.length === 0 ? <p className="mt-10 text-ink-soft">{t("noReceivables")}</p> : (
        <ul className="mt-10 grid gap-4" data-testid="receivables">
          {rows.map((r) => (
            <li key={r.id} className="rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line" data-doc={r.number}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-bold">{r.client_name ?? t("noClient")}</p>
                  <p className="text-sm text-ink-soft">
                    <Link href={`/app/${ws.slug}/documents/${r.id}`} className="font-semibold text-tunnel hover:underline">{t("docRef", { n: r.number })}</Link>
                    {" · "}{t("dueOn", { date: day(r.due_date ?? r.issue_date) })}
                  </p>
                </div>
                <div className="text-end">
                  <p className="text-2xl font-extrabold tabular-nums" data-balance={r.balance}>{money(r.balance)}</p>
                  <p className="text-sm text-ink-soft tabular-nums">{t("paidOf", { paid: money(r.paid), total: money(r.total) })}</p>
                </div>
              </div>
              <p className="mt-2 flex flex-wrap gap-2 text-sm">
                {r.days_late > 0
                  ? <span className="rounded-full bg-bad/10 px-2.5 py-0.5 font-semibold text-bad">{t("daysLate", { n: r.days_late })}</span>
                  : <span className="rounded-full bg-ok/10 px-2.5 py-0.5 font-semibold text-ok">{t("notLate")}</span>}
                <span className="rounded-full bg-ink/5 px-2.5 py-0.5" data-reminders={r.reminders}>
                  {r.reminders ? t("remindedTimes", { n: r.reminders, date: day(r.last_reminder!) }) : t("neverReminded")}
                </span>
              </p>
              {manage && (
                <div className="mt-4 grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
                  <details className="rounded-[16px] bg-paper p-4 ring-1 ring-line">
                    <summary className="cursor-pointer font-semibold">{t("recordPayment")}</summary>
                    <FinForm action={recordPayment} submit={t("savePayment")} className="mt-3 grid gap-3" testId={`pay-${r.number}`}>
                      <input type="hidden" name="org" value={ws.id} /><input type="hidden" name="doc" value={r.id} />
                      <div className="grid gap-3 sm:grid-cols-2 [&>*]:min-w-0">
                        <TextField id={`amount-${r.id}`} name="amount" label={t("amountReceived")} inputMode="decimal" defaultValue={(Number(r.balance) / 100).toFixed(2)} required />
                        <TextField id={`paid_on-${r.id}`} name="paid_on" type="date" label={t("paidOn")} defaultValue={today} max={today} required />
                        <SelectField id={`method-${r.id}`} name="method" label={t("method")} defaultValue="bank_transfer">
                          {METHODS.map((m) => <option key={m} value={m}>{t(`m_${m}`)}</option>)}
                        </SelectField>
                        <TextField id={`reference-${r.id}`} name="reference" label={t("reference")} maxLength={80} />
                      </div>
                    </FinForm>
                  </details>
                  <details className="rounded-[16px] bg-paper p-4 ring-1 ring-line">
                    <summary className="cursor-pointer font-semibold">{t("sendReminder")}</summary>
                    <FinForm action={remindPayment} submit={t("remind")} className="mt-3 grid gap-3" testId={`remind-${r.number}`}>
                      <input type="hidden" name="doc" value={r.id} />
                      <SelectField id={`channel-${r.id}`} name="channel" label={t("channel")} defaultValue={r.client_email ? "email" : "phone"}>
                        {r.client_email && <option value="email">{t("ch_email")}</option>}
                        <option value="phone">{t("ch_phone")}</option><option value="whatsapp">{t("ch_whatsapp")}</option><option value="other">{t("ch_other")}</option>
                      </SelectField>
                      <TextField id={`note-${r.id}`} name="note" label={t("reminderNote")} maxLength={300} />
                      <p className="text-sm text-ink-soft">{t("reminderHint")}</p>
                    </FinForm>
                  </details>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
