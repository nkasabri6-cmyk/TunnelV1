import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { hasDisputes } from "@/lib/data/features";
import { shekel } from "@/lib/domain/pricing";
import { createClient } from "@/lib/supabase/server";

type Month = { month: string; payments: number; collected: number; refunded: number; commission: number; net: number; disputes: number };
type Issue = { kind: string; order_id: string; order_number: string; vendor_org_id: string; expected: number; actual: number };
const MONEY = new Set(["overpaid", "refunds_mismatch", "settlement_mismatch", "settlement_missing"]);

/** Monthly payments report + reconciliation, for one business (vendor) or for all of TUNNEL (vendor = null). Real data only. */
export async function FinanceChecks({ vendor }: { vendor: string | null }) {
  if (!(await hasDisputes())) return null;
  const [t, format, locale] = await Promise.all([getTranslations("pay"), getFormatter(), getLocale()]);
  const supabase = await createClient();
  const [{ data: rep }, { data: rec }] = await Promise.all([
    supabase.rpc("payments_report", { p_vendor: vendor, p_months: 6 }),
    supabase.rpc("payments_reconcile", { p_vendor: vendor }),
  ]);
  const months = (rep ?? []) as Month[];
  const issues = (rec ?? []) as Issue[];
  const m = (a: number) => <span dir="ltr">{shekel(Number(a), locale)}</span>;
  return (
    <div className="mt-8 grid min-w-0 gap-6 [&>*]:min-w-0">
      <section className="rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line" data-testid="reconcile">
        <h2 className="text-lg font-bold">{t("reconcile")}</h2>
        {issues.length === 0 ? <p className="mt-2 font-semibold text-ok">{t("reconcileOk")}</p> : (
          <>
            <p className="mt-2 font-semibold text-bad">{t("reconcileIssues", { n: issues.length })}</p>
            <ul className="mt-3 grid gap-2 text-sm">
              {issues.map((i, k) => (
                <li key={k} className="flex flex-wrap gap-x-3 rounded-[12px] bg-bad/6 p-3" data-kind={i.kind}>
                  <b>{t(`k_${i.kind}`)}</b><span dir="ltr">{i.order_number}</span>
                  {MONEY.has(i.kind) && <span className="ms-auto">{t("expected")}: {m(i.expected)} · {t("actual")}: {m(i.actual)}</span>}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      <section className="min-w-0 rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line" data-testid="pay-report">
        <h2 className="text-lg font-bold">{t("report")}</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead><tr className="text-start text-ink-soft">{["month", "r_payments", "r_collected", "r_refunded", "r_commission", "r_net", "r_disputes"].map((k) => <th key={k} className="py-2 text-start font-semibold">{t(k)}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">
              {months.map((r) => (
                <tr key={r.month}>
                  <td className="py-2 font-semibold">{format.dateTime(new Date(r.month), { month: "long", year: "numeric" })}</td>
                  <td>{r.payments}</td><td>{m(r.collected)}</td><td>{m(r.refunded)}</td><td>{m(r.commission)}</td><td className="font-bold">{m(r.net)}</td><td>{r.disputes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
