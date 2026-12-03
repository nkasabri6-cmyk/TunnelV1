import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { PayForm } from "@/components/payments/pay-form";
import { TextField } from "@/components/ui/field";
import { confirmTransfer, payTest, refund, reportTransfer } from "@/lib/actions/payments";
import { shekel } from "@/lib/domain/pricing";
import { createClient } from "@/lib/supabase/server";

type Payment = { id: string; amount: number; method: string; status: string; reference: string | null; refunded: number; test: boolean; created_at: string; failure_reason: string | null };
const pill: Record<string, string> = { pending: "bg-warn/12 text-warn", succeeded: "bg-ok/12 text-ok", failed: "bg-bad/10 text-bad", cancelled: "bg-ink/6 text-ink-soft" };

async function load(orderId: string) {
  const supabase = await createClient();
  const [{ data: payments }, { data: due }] = await Promise.all([
    supabase.from("payments").select("id, amount, method, status, reference, refunded, test, created_at, failure_reason").eq("order_id", orderId).order("created_at", { ascending: false }),
    supabase.rpc("order_amount_due", { p_order: orderId }),
  ]);
  return { payments: (payments ?? []) as Payment[], due: Number(due ?? 0) };
}

async function History({ payments }: { payments: Payment[] }) {
  const [t, format, locale] = await Promise.all([getTranslations("pay"), getFormatter(), getLocale()]);
  if (!payments.length) return null;
  return (
    <ul className="mt-4 divide-y divide-line border-t border-line" data-testid="payments">
      {payments.map((p) => (
        <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3 text-sm">
          <span className="font-semibold">{t(`m_${p.method}`)}</span>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${pill[p.status]}`}>{t(`s_${p.status}`)}</span>
          {p.reference && <span className="text-ink-soft" dir="ltr">{p.reference}</span>}
          <span className="ms-auto font-bold" dir="ltr">{shekel(p.amount, locale)}</span>
          {p.refunded > 0 && <span className="w-full text-end text-wine">{t("refundedSoFar")}: <span dir="ltr">{shekel(p.refunded, locale)}</span></span>}
          <span className="w-full text-xs text-ink-soft">{format.dateTime(new Date(p.created_at), { dateStyle: "medium", timeStyle: "short" })}</span>
        </li>
      ))}
    </ul>
  );
}

/** Customer: pay what's due (test card in the demo, or report a bank transfer) and see the payment history. */
export async function CustomerPayment({ orderId, status }: { orderId: string; status: string }) {
  const [t, locale] = await Promise.all([getTranslations("pay"), getLocale()]);
  const { payments, due } = await load(orderId);
  const pending = payments.find((p) => p.status === "pending");
  const closed = ["declined", "cancelled"].includes(status);
  if (closed && !payments.length) return null;
  return (
    <section aria-labelledby="pay" className="rounded-[24px] bg-paper p-5 ring-1 ring-line" data-testid="customer-payment">
      <h2 id="pay" className="text-lg font-extrabold">{t("title")}</h2>
      {due > 0 && !pending ? (
        <>
          <p className="mt-2 text-2xl font-extrabold" data-due={due}>{t("due")}: <span dir="ltr">{shekel(due, locale)}</span></p>
          <p className="mt-2 rounded-[12px] bg-warn/10 p-3 text-sm">{t("testMode")}</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <PayForm action={payTest} submit={t("payTest")} variant="primary" size="lg" className="grid gap-2"><input type="hidden" name="order" value={orderId} /><input type="hidden" name="outcome" value="success" /></PayForm>
            <PayForm action={payTest} submit={t("payDecline")} variant="quiet" size="lg" className="grid gap-2"><input type="hidden" name="order" value={orderId} /><input type="hidden" name="outcome" value="decline" /></PayForm>
          </div>
          <details className="mt-4 rounded-[14px] bg-cream p-4">
            <summary className="cursor-pointer font-semibold">{t("orTransfer")}</summary>
            <p className="mt-2 text-sm text-ink-soft">{t("transferHint")}</p>
            <PayForm action={reportTransfer} submit={t("reportTransfer")} className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
              <input type="hidden" name="order" value={orderId} />
              <TextField name="reference" label={t("reference")} dir="ltr" required minLength={2} maxLength={80} />
            </PayForm>
          </details>
        </>
      ) : pending ? (
        <p className="mt-2 rounded-[12px] bg-warn/10 p-3 font-semibold">{t("transferPending")}</p>
      ) : payments.some((p) => p.status === "succeeded") ? (
        <p className="mt-2 rounded-[12px] bg-ok/10 p-3 font-semibold text-ok">{t("allPaid")}</p>
      ) : (
        <p className="mt-2 text-ink-soft">{t("notYet")}</p>
      )}
      <History payments={payments} />
      <p className="mt-3 text-xs text-ink-soft">{t("notInvoice")}</p>
    </section>
  );
}

/** Business: payments on this order, confirm a transfer, refund, and what TUNNEL will pay out. */
export async function VendorPayment({ orderId, canManage }: { orderId: string; canManage: boolean }) {
  const [t, locale] = await Promise.all([getTranslations("pay"), getLocale()]);
  const { payments } = await load(orderId);
  const supabase = await createClient();
  const { data: entry } = await supabase.from("settlement_entries").select("gross, commission, commission_vat, net, status, collected_by").eq("order_id", orderId).maybeSingle();
  if (!payments.length) return null;
  const pending = payments.find((p) => p.status === "pending");
  const refundable = payments.find((p) => p.status === "succeeded" && p.amount > p.refunded);
  const money = (a: number) => <span dir="ltr">{shekel(a, locale)}</span>;
  return (
    <section className="rounded-[20px] bg-paper p-5 ring-1 ring-line" data-testid="vendor-payment">
      <h2 className="text-lg font-bold">{t("history")}</h2>
      <History payments={payments} />
      {pending && canManage && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-[14px] bg-warn/10 p-3">
          <span className="font-semibold">{t("transferPending")} · <span dir="ltr">{pending.reference}</span></span>
          <PayForm action={confirmTransfer} submit={t("confirmReceived")} variant="primary" size="sm" className="flex flex-wrap items-center gap-2"><input type="hidden" name="payment" value={pending.id} /><input type="hidden" name="received" value="true" /></PayForm>
          <PayForm action={confirmTransfer} submit={t("notReceived")} variant="ghost" size="sm" className="flex flex-wrap items-center gap-2"><input type="hidden" name="payment" value={pending.id} /><input type="hidden" name="received" value="false" /></PayForm>
        </div>
      )}
      {refundable && canManage && entry?.status !== "paid" && (
        <details className="mt-3 rounded-[14px] bg-cream p-4">
          <summary className="cursor-pointer font-semibold">{t("refund")}</summary>
          <p className="mt-1 text-sm text-ink-soft">{t("refundable", { amount: shekel(refundable.amount - refundable.refunded, locale) })}</p>
          <PayForm action={refund} submit={t("doRefund")} variant="danger" className="mt-3 grid gap-2 sm:grid-cols-2 sm:items-end">
            <input type="hidden" name="payment" value={refundable.id} />
            <TextField name="amount" type="number" step="0.01" min="0.01" max={(refundable.amount - refundable.refunded) / 100} label={t("refundAmount")} required />
            <TextField name="reason" label={t("refundReason")} required minLength={2} maxLength={300} />
          </PayForm>
        </details>
      )}
      {entry && (
        <dl className="mt-4 grid grid-cols-[1fr_auto] gap-y-1 border-t border-line pt-3 text-sm" data-testid="settlement">
          <dt className="col-span-2 mb-1 font-bold">{t("settlement")}</dt>
          <dt className="text-ink-soft">{t("gross")}</dt><dd>{money(entry.gross)}</dd>
          <dt className="text-ink-soft">{t("commission")}</dt><dd>−{money(entry.commission)}</dd>
          <dt className="text-ink-soft">{t("commissionVat")}</dt><dd>−{money(entry.commission_vat)}</dd>
          <dt className="font-bold">{t("net")}</dt><dd className="font-bold">{money(entry.net)}</dd>
          <dd className="col-span-2 text-ink-soft" data-status={entry.status}>{entry.collected_by === "vendor" ? t("collectedByVendor") : t(`st_${entry.status}`)}</dd>
        </dl>
      )}
    </section>
  );
}
