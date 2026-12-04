import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { FinanceNav } from "@/components/finance/nav";
import { Notice } from "@/components/ui/notice";
import { hasFinanceCenter } from "@/lib/data/features";
import { shekelFmt } from "@/lib/domain/documents";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Row = { month: string; expected_in: number; expected_out: number; net: number };
const PERIODS = [3, 6, 12];

export default async function CashflowPage({ params, searchParams }: { params: Promise<{ locale: Locale; org: string }>; searchParams: Promise<{ months?: string; opening?: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  const t = await getTranslations("fin");
  const format = await getFormatter();
  if (!(await hasFinanceCenter())) notFound();
  if (!can("finance.view")) return <Notice tone="warn">{t("noAccess")}</Notice>;
  const sp = await searchParams;
  const months = PERIODS.includes(Number(sp.months)) ? Number(sp.months) : 6;
  const openingIls = Number(String(sp.opening ?? "").replace(/[,\s₪]/g, ""));
  const opening = Number.isFinite(openingIls) && Math.abs(openingIls) < 1e9 ? Math.round(openingIls * 100) : 0;
  const supabase = await createClient();
  const rows = ((await supabase.rpc("cashflow_forecast", { p_org: ws.id, p_months: months })).data ?? []) as Row[];
  const money = (a: number) => shekelFmt(Number(a), locale);
  let run = opening;
  const data = rows.map((r) => { run += Number(r.net); return { ...r, balance: run, label: format.dateTime(new Date(`${r.month}T00:00:00Z`), { month: "short", year: "2-digit", timeZone: "UTC" }) }; });
  const max = Math.max(1, ...data.flatMap((r) => [Number(r.expected_in), Number(r.expected_out)]));
  const firstNegative = data.find((r) => r.balance < 0);
  const base = `/app/${ws.slug}/finance/cashflow`;
  const tab = (on: boolean) => `inline-flex h-9 items-center rounded-full px-4 text-sm font-semibold ${on ? "bg-ink text-paper" : "hover:bg-ink/5"}`;
  return (
    <div className="mx-auto max-w-7xl">
      <h1 className="display text-4xl text-tunnel [overflow-wrap:anywhere] sm:text-5xl">{t("cashflowTitle")}</h1>
      <p className="mt-3 max-w-[70ch] text-ink-soft">{t("cashflowIntro")}</p>
      <FinanceNav slug={ws.slug} active="cashflow" />
      <div className="mt-8 flex flex-wrap items-end justify-between gap-4">
        <form className="flex flex-wrap items-end gap-2" data-testid="opening-form">
          <input type="hidden" name="months" value={months} />
          <label className="grid gap-1 text-sm font-semibold">{t("openingBalance")}
            <input name="opening" inputMode="decimal" defaultValue={opening ? (opening / 100).toFixed(0) : ""} className="h-10 w-40 rounded-[var(--radius-field)] border border-line bg-sheet px-3 font-normal" />
          </label>
          <button className="h-10 rounded-full bg-tunnel px-4 text-sm font-semibold text-paper">{t("update")}</button>
        </form>
        <nav className="flex gap-1">{PERIODS.map((p) => <Link key={p} href={`${base}?months=${p}${opening ? `&opening=${opening / 100}` : ""}`} className={tab(p === months)}>{t("nextMonths", { n: p })}</Link>)}</nav>
      </div>
      {firstNegative && <div className="mt-6"><Notice tone="warn">{t("goesNegative", { month: firstNegative.label })}</Notice></div>}
      <figure className="mt-8 rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line" aria-label={t("cashflowChart")}>
        <div className="flex h-48 items-end gap-2 border-b border-line sm:gap-4">
          {data.map((r) => (
            <div key={r.month} className="flex h-full flex-1 items-end justify-center gap-1" title={`${r.label}: +${money(r.expected_in)} / −${money(r.expected_out)}`}>
              <span className="w-full max-w-7 rounded-t-[6px] bg-tunnel" style={{ height: `${Math.max((Number(r.expected_in) / max) * 100, Number(r.expected_in) ? 2 : 0)}%` }} />
              <span className="w-full max-w-7 rounded-t-[6px] bg-[#8f97e3]" style={{ height: `${Math.max((Number(r.expected_out) / max) * 100, Number(r.expected_out) ? 2 : 0)}%` }} />
            </div>
          ))}
        </div>
        <figcaption className="mt-2 flex gap-2 text-center text-xs text-ink-soft sm:gap-4">{data.map((r) => <span key={r.month} className="flex-1">{r.label}</span>)}</figcaption>
      </figure>
      <div className="mt-8 overflow-x-auto">
        <table className="w-full min-w-[34rem] tabular-nums" data-testid="cashflow">
          <thead className="border-b border-line text-sm text-ink-soft">
            <tr><th className="py-2 text-start font-medium">{t("month")}</th><th className="py-2 text-end font-medium">{t("expectedIn")}</th><th className="py-2 text-end font-medium">{t("expectedOut")}</th><th className="py-2 text-end font-medium">{t("net")}</th><th className="py-2 text-end font-medium">{t("balance")}</th></tr>
          </thead>
          <tbody className="divide-y divide-line">
            {data.map((r) => (
              <tr key={r.month} data-month={r.month} data-in={r.expected_in} data-out={r.expected_out}>
                <td className="py-3 font-semibold">{r.label}</td>
                <td className="py-3 text-end text-ok">{money(r.expected_in)}</td>
                <td className="py-3 text-end">{money(r.expected_out)}</td>
                <td className={`py-3 text-end font-bold ${Number(r.net) < 0 ? "text-bad" : ""}`}>{money(r.net)}</td>
                <td className={`py-3 text-end ${r.balance < 0 ? "font-bold text-bad" : ""}`}>{money(r.balance)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-4 max-w-[70ch] text-sm text-ink-soft">{t("cashflowNote")}</p>
    </div>
  );
}
