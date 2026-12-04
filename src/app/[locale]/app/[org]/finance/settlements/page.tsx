import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { hasPayments } from "@/lib/data/features";
import { FinanceChecks } from "@/components/payments/finance-checks";
import { shekel } from "@/lib/domain/pricing";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Entry = { order_id: string; gross: number; commission: number; commission_vat: number; net: number; status: string; collected_by: string; updated_at: string; orders: { number: string } | null };

/** The business's ledger with TUNNEL: paid orders, commission, what's ready for payout, and payouts. */
export default async function Settlements({ params }: { params: Promise<{ locale: Locale; org: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  if (!can("finance.view") && !can("finance.manage")) notFound();
  if (!(await hasPayments())) notFound();
  const [t, format] = await Promise.all([getTranslations("pay"), getFormatter()]);
  const supabase = await createClient();
  const [{ data: entries }, { data: payouts }] = await Promise.all([
    supabase.from("settlement_entries").select("order_id, gross, commission, commission_vat, net, status, collected_by, updated_at, orders(number)").eq("vendor_org_id", ws.id).order("updated_at", { ascending: false }).limit(300),
    supabase.from("payouts").select("id, amount, entries, status, reference, paid_at, created_at").eq("vendor_org_id", ws.id).order("created_at", { ascending: false }),
  ]);
  const rows = (entries ?? []) as unknown as Entry[];
  const viaProvider = rows.filter((r) => r.collected_by === "provider");
  const sum = (st: string[]) => viaProvider.filter((r) => st.includes(r.status)).reduce((a, r) => a + r.net, 0);
  const due = rows.filter((r) => r.collected_by === "vendor" && r.status !== "reversed").reduce((a, r) => a + r.commission + r.commission_vat, 0);
  const money = (a: number) => <span dir="ltr">{shekel(a, locale)}</span>;
  const tiles: [string, number][] = [["available", sum(["available"])], ["pendingTotal", sum(["pending", "in_payout"])], ["paidTotal", sum(["paid"])], ...(due ? [["commissionDue", due] as [string, number]] : [])];
  return (
    <div className="mx-auto min-w-0 max-w-6xl">
      <Link href={`/app/${ws.slug}/finance`} className="text-sm font-semibold text-tunnel hover:underline">{(await getTranslations("modules"))("finance")}</Link>
      <h1 className="mt-3 display text-4xl text-tunnel">{t("ledgerTitle")}</h1>
      <p className="mt-2 max-w-[70ch] text-ink-soft">{t("ledgerSub")}</p>
      <dl className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="ledger-tiles">
        {tiles.map(([k, v]) => <div key={k} className="rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line"><dt className="text-sm text-ink-soft">{t(k)}</dt><dd className="mt-1 text-2xl font-extrabold" data-value={v}>{money(v)}</dd></div>)}
      </dl>
      {rows.length === 0 ? <p className="mt-8 rounded-[20px] bg-cream p-6 text-ink-soft">{t("noEntries")}</p> : (
        <div className="mt-8 overflow-x-auto rounded-[var(--radius-panel)] ring-1 ring-line">
          <table className="w-full min-w-[640px] text-sm" data-testid="ledger">
            <thead className="bg-sheet text-ink-soft"><tr>{["order", "gross", "commission", "net", "status"].map((h) => <th key={h} className="px-4 py-3 text-start font-semibold">{h === "commission" ? t("commissionTotal") : t(h)}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r.order_id}>
                  <td className="px-4 py-3"><Link href={`/app/${ws.slug}/orders/${r.order_id}`} className="font-semibold text-tunnel hover:underline" dir="ltr">{r.orders?.number}</Link></td>
                  <td className="px-4 py-3">{money(r.gross)}</td>
                  <td className="px-4 py-3">−{money(r.commission + r.commission_vat)}</td>
                  <td className="px-4 py-3 font-bold">{money(r.net)}</td>
                  <td className="px-4 py-3">{r.collected_by === "vendor" ? t("collectedByVendor") : t(`st_${r.status}`)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h2 className="mt-10 text-xl font-extrabold">{t("payouts")}</h2>
      {(payouts ?? []).length === 0 ? <p className="mt-3 text-ink-soft">{t("noPayouts")}</p> : (
        <ul className="mt-3 divide-y divide-line rounded-[var(--radius-panel)] ring-1 ring-line" data-testid="vendor-payouts">
          {(payouts ?? []).map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
              <b>{money(p.amount)}</b><span className="text-ink-soft">{t("orders")}: {p.entries}</span>
              <span className="rounded-full bg-mist px-2.5 py-0.5 text-xs font-semibold">{t(`ps_${p.status}`)}</span>
              {p.reference && <span dir="ltr" className="text-ink-soft">{p.reference}</span>}
              <span className="ms-auto text-ink-soft">{format.dateTime(new Date(p.paid_at ?? p.created_at), { dateStyle: "medium" })}</span>
            </li>
          ))}
        </ul>
      )}
      <FinanceChecks vendor={ws.id} />
    </div>
  );
}
