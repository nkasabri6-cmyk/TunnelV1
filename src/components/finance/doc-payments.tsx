import { getFormatter, getTranslations } from "next-intl/server";
import { FinForm } from "@/components/finance/fin-form";
import { SelectField, TextField } from "@/components/ui/field";
import { deletePayment, recordPayment } from "@/lib/actions/finance-center";
import { israelToday } from "@/lib/domain/dates";
import { shekelFmt } from "@/lib/domain/documents";
import { createClient } from "@/lib/supabase/server";

type Pay = { id: string; amount: number; paid_on: string; method: string; reference: string | null };
const METHODS = ["bank_transfer", "credit_card", "bit", "cash", "check", "other"];

/** Payments received against an invoice record, with the balance and a form to record more (finance permissions only). */
export async function DocPayments({ orgId, doc, locale, manage }: { orgId: string; doc: { id: string; total: number; status: string; due_date: string | null }; locale: string; manage: boolean }) {
  const t = await getTranslations("fin");
  const format = await getFormatter();
  const supabase = await createClient();
  const pays = ((await supabase.from("doc_payments").select("id,amount,paid_on,method,reference").eq("document_id", doc.id).order("paid_on")).data ?? []) as Pay[];
  const paid = pays.reduce((s, p) => s + p.amount, 0);
  const balance = doc.total - paid;
  const money = (a: number) => shekelFmt(a, locale);
  const day = (d: string) => format.dateTime(new Date(d), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const open = ["sent", "accepted"].includes(doc.status) && balance > 0;
  return (
    <section className="mt-8 rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line print:hidden" aria-labelledby="pays" data-testid="doc-payments">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="pays" className="text-xl font-extrabold">{t("paymentsTitle")}</h2>
        <p className="tabular-nums">{t("paidOf", { paid: money(paid), total: money(doc.total) })} · <strong data-balance={balance}>{t("balanceIs", { amount: money(balance) })}</strong></p>
      </div>
      {doc.due_date && <p className="mt-1 text-sm text-ink-soft">{t("dueOn", { date: day(doc.due_date) })}</p>}
      {pays.length > 0 && (
        <ul className="mt-4 divide-y divide-line border-y border-line">
          {pays.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5" data-payment={p.amount}>
              <span>{day(p.paid_on)} · {t(`m_${p.method}`)}{p.reference && ` · ${p.reference}`}</span>
              <span className="flex items-center gap-2">
                <span className="font-bold tabular-nums">{money(p.amount)}</span>
                {manage && <FinForm action={deletePayment} submit={t("undo")} variant="ghost" size="sm" className="flex items-center gap-2"><input type="hidden" name="id" value={p.id} /></FinForm>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {manage && open && (
        <FinForm action={recordPayment} submit={t("savePayment")} className="mt-4 grid gap-3" testId="doc-pay-form">
          <input type="hidden" name="org" value={orgId} /><input type="hidden" name="doc" value={doc.id} />
          <div className="grid gap-3 sm:grid-cols-4 [&>*]:min-w-0">
            <TextField name="amount" label={t("amountReceived")} inputMode="decimal" defaultValue={(balance / 100).toFixed(2)} required />
            <TextField name="paid_on" type="date" label={t("paidOn")} defaultValue={israelToday()} max={israelToday()} required />
            <SelectField name="method" label={t("method")} defaultValue="bank_transfer">{METHODS.map((m) => <option key={m} value={m}>{t(`m_${m}`)}</option>)}</SelectField>
            <TextField name="reference" label={t("reference")} maxLength={80} />
          </div>
        </FinForm>
      )}
      <p className="mt-4 text-sm text-ink-soft">{t("notTaxInvoice")}</p>
    </section>
  );
}
