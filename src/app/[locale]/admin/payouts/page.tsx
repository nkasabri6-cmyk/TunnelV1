import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { Notice } from "@/components/ui/notice";
import { TextField } from "@/components/ui/field";
import { PayForm } from "@/components/payments/pay-form";
import { createPayout, markPayout } from "@/lib/actions/payments";
import { hasPayments } from "@/lib/data/features";
import { FinanceChecks } from "@/components/payments/finance-checks";
import { shekel } from "@/lib/domain/pricing";
import { requireStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

/** TUNNEL finance: balances per business, payouts to create and to mark as transferred. */
export default async function Payouts({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireStaff(locale, ["admin", "finance"]);
  if (!(await hasPayments())) notFound();
  const [t, format] = await Promise.all([getTranslations("pay"), getFormatter()]);
  const supabase = await createClient();
  const [{ data: entries }, { data: payouts }] = await Promise.all([
    supabase.from("settlement_entries").select("vendor_org_id, gross, commission, commission_vat, net, status, collected_by").limit(10000),
    supabase.from("payouts").select("id, vendor_org_id, amount, entries, status, reference, created_at, paid_at").order("created_at", { ascending: false }).limit(200),
  ]);
  const all = entries ?? [];
  const ids = [...new Set([...all.map((e) => e.vendor_org_id), ...(payouts ?? []).map((p) => p.vendor_org_id)])];
  const { data: names } = await supabase.rpc("org_display_names", { p_ids: ids });
  const name = new Map(((names ?? []) as { id: string; name: string }[]).map((n) => [n.id, n.name]));
  const byVendor = new Map<string, { available: number; n: number }>();
  for (const e of all.filter((e) => e.status === "available" && e.collected_by === "provider")) { const v = byVendor.get(e.vendor_org_id) ?? { available: 0, n: 0 }; v.available += e.net; v.n++; byVendor.set(e.vendor_org_id, v); }
  const live = all.filter((e) => e.status !== "reversed");
  const due = live.filter((e) => e.collected_by === "vendor").reduce((a, e) => a + e.commission + e.commission_vat, 0);
  const money = (a: number) => <span dir="ltr">{shekel(a, locale)}</span>;
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="text-[clamp(1.8rem,4vw,2.4rem)] font-extrabold">{t("adminTitle")}</h1>
      <p className="mt-1 max-w-2xl text-ink-soft">{t("adminSub")}</p>
      <div className="mt-4"><Notice tone="warn">{t("noProvider")}</Notice></div>
      <dl className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {([["volume", live.reduce((a, e) => a + e.gross, 0)], ["commissionTotal", live.reduce((a, e) => a + e.commission, 0)], ["available", [...byVendor.values()].reduce((a, v) => a + v.available, 0)], ["commissionDue", due]] as [string, number][]).map(([k, v]) => (
          <div key={k} className="rounded-[20px] bg-paper p-5 ring-1 ring-line"><dt className="text-sm text-ink-soft">{t(k)}</dt><dd className="mt-1 text-2xl font-extrabold">{money(v)}</dd></div>
        ))}
      </dl>
      <h2 className="mt-8 text-lg font-bold">{t("available")}</h2>
      {byVendor.size === 0 ? <p className="mt-3 rounded-[20px] bg-cream p-5 text-ink-soft">{t("nothingAvailable")}</p> : (
        <ul className="mt-3 divide-y divide-line rounded-[20px] bg-paper ring-1 ring-line" data-testid="balances">
          {[...byVendor.entries()].map(([id, v]) => (
            <li key={id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <span className="font-semibold">{name.get(id) ?? "—"}</span><span className="text-sm text-ink-soft">{t("orders")}: {v.n}</span>
              <span className="ms-auto font-bold">{money(v.available)}</span>
              <PayForm action={createPayout} submit={t("createPayout")} variant="primary" size="sm" className="flex items-center gap-2"><input type="hidden" name="vendor" value={id} /></PayForm>
            </li>
          ))}
        </ul>
      )}
      <h2 className="mt-8 text-lg font-bold">{t("payouts")}</h2>
      {(payouts ?? []).length === 0 ? <p className="mt-3 text-ink-soft">{t("noPayouts")}</p> : (
        <ul className="mt-3 divide-y divide-line rounded-[20px] bg-paper ring-1 ring-line" data-testid="payouts">
          {(payouts ?? []).map((p) => (
            <li key={p.id} className="grid gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              <span className="flex flex-wrap items-center gap-2"><b>{name.get(p.vendor_org_id) ?? "—"}</b> {money(p.amount)}
                <span className="text-sm text-ink-soft">{t("orders")}: {p.entries}</span>
                <span className="rounded-full bg-mist px-2.5 py-0.5 text-xs font-semibold" data-status={p.status}>{t(`ps_${p.status}`)}</span>
                {p.reference && <span dir="ltr" className="text-sm text-ink-soft">{p.reference}</span>}
                <span className="text-sm text-ink-soft">{format.dateTime(new Date(p.paid_at ?? p.created_at), { dateStyle: "medium" })}</span></span>
              {p.status === "draft" && (
                <span className="flex flex-wrap items-end gap-2">
                  <PayForm action={markPayout} submit={t("markPaid")} variant="primary" size="sm" className="flex flex-wrap items-end gap-2">
                    <input type="hidden" name="payout" value={p.id} /><input type="hidden" name="paid" value="true" />
                    <TextField name="reference" label={t("bankRef")} dir="ltr" required minLength={2} maxLength={80} />
                  </PayForm>
                  <PayForm action={markPayout} submit={t("cancelPayout")} variant="ghost" size="sm" className="flex items-end gap-2"><input type="hidden" name="payout" value={p.id} /><input type="hidden" name="paid" value="false" /></PayForm>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <FinanceChecks vendor={null} />
    </div>
  );
}
