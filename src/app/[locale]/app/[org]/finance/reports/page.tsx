import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { FinanceNav } from "@/components/finance/nav";
import { Notice } from "@/components/ui/notice";
import { hasFinanceCenter } from "@/lib/data/features";
import { israelToday } from "@/lib/domain/dates";
import { shekelFmt } from "@/lib/domain/documents";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Sum = { income: number; expenses: number; profit: number; media_in: number; media_out: number };
type B = { dim: "category" | "contact"; kind: "income" | "expense"; key: string; label: string; amount: number; vat: number; entries: number };
const iso = /^\d{4}-\d{2}-\d{2}$/;

export default async function ReportsPage({ params, searchParams }: { params: Promise<{ locale: Locale; org: string }>; searchParams: Promise<{ from?: string; to?: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  const t = await getTranslations("fin");
  const tb = await getTranslations("biz");
  if (!(await hasFinanceCenter())) notFound();
  if (!can("finance.view")) return <Notice tone="warn">{t("noAccess")}</Notice>;
  const sp = await searchParams;
  const today = israelToday();
  const from = iso.test(sp.from ?? "") ? sp.from! : `${today.slice(0, 4)}-01-01`;
  const to = iso.test(sp.to ?? "") && sp.to! >= from ? sp.to! : today;
  const supabase = await createClient();
  const [sum, br, rec] = await Promise.all([
    supabase.rpc("finance_summary", { p_org: ws.id, p_from: from, p_to: to }),
    supabase.rpc("finance_breakdown", { p_org: ws.id, p_from: from, p_to: to }),
    supabase.rpc("receivables", { p_org: ws.id }),
  ]);
  const tot = ((sum.data ?? []) as Sum[]).reduce((a, r) => ({ income: a.income + Number(r.income), expenses: a.expenses + Number(r.expenses), media_in: a.media_in + Number(r.media_in ?? 0), media_out: a.media_out + Number(r.media_out ?? 0) }),
    { income: 0, expenses: 0, media_in: 0, media_out: 0 });
  const profit = tot.income - tot.expenses;
  const rows = (br.data ?? []) as B[];
  const recv = ((rec.data ?? []) as { balance: number; days_late: number }[]);
  const owed = recv.reduce((s, r) => s + Number(r.balance), 0), late = recv.filter((r) => r.days_late > 0).reduce((s, r) => s + Number(r.balance), 0);
  const money = (a: number) => shekelFmt(Number(a), locale);
  const list = (dim: B["dim"], kind: B["kind"]) => rows.filter((r) => r.dim === dim && r.kind === kind).slice(0, 10);
  const Block = ({ dim, kind, title }: { dim: B["dim"]; kind: B["kind"]; title: string }) => {
    const items = list(dim, kind);
    const top = Math.max(1, ...items.map((r) => Number(r.amount)));
    return (
      <section className="rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line" data-testid={`report-${dim}-${kind}`}>
        <h3 className="text-lg font-extrabold">{title}</h3>
        {items.length === 0 ? <p className="mt-3 text-sm text-ink-soft">{t("noData")}</p> : (
          <ul className="mt-3 grid gap-2.5">
            {items.map((r) => (
              <li key={r.key} data-key={r.key}>
                <div className="flex justify-between gap-3 text-sm"><span className="min-w-0 truncate">{dim === "category" ? tb(`cat_${r.label}`) : r.label === "-" ? t("noContact") : r.label}</span><span className="tabular-nums">{money(r.amount)}</span></div>
                <div className="mt-1 h-1.5 rounded-full bg-line"><div className={`h-full rounded-full ${kind === "income" ? "bg-tunnel" : "bg-[#8f97e3]"}`} style={{ width: `${(Number(r.amount) / top) * 100}%` }} /></div>
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  };
  return (
    <div className="mx-auto max-w-7xl">
      <h1 className="display text-4xl text-tunnel [overflow-wrap:anywhere] sm:text-5xl">{t("reportsTitle")}</h1>
      <p className="mt-3 max-w-[70ch] text-ink-soft">{t("reportsIntro")}</p>
      <FinanceNav slug={ws.slug} active="reports" />
      <form className="mt-8 flex flex-wrap items-end gap-3" data-testid="report-period">
        <label className="grid gap-1 text-sm font-semibold">{t("from")}<input type="date" name="from" defaultValue={from} className="h-10 rounded-[var(--radius-field)] border border-line bg-sheet px-3 font-normal" /></label>
        <label className="grid gap-1 text-sm font-semibold">{t("to")}<input type="date" name="to" defaultValue={to} className="h-10 rounded-[var(--radius-field)] border border-line bg-sheet px-3 font-normal" /></label>
        <button className="h-10 rounded-full bg-tunnel px-4 text-sm font-semibold text-paper">{t("update")}</button>
        <a href={`/${locale}/app/${ws.slug}/finance/export?from=${from}&to=${to}`} className="inline-flex h-10 items-center rounded-full px-4 text-sm font-semibold text-tunnel ring-1 ring-line hover:bg-ink/5" data-testid="export-csv">{t("exportCsv")}</a>
      </form>

      <section className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4 [&>*]:min-w-0" data-testid="pnl">
        <div className="rounded-[var(--radius-panel)] bg-tunnel p-5 text-paper"><p className="text-paper/75">{t("netProfit")}</p><p className="mt-1 text-3xl font-extrabold tabular-nums" data-profit={profit}>{money(profit)}</p>
          {tot.income > 0 && <p className="text-sm text-paper/80">{t("margin", { pct: Math.round((profit / tot.income) * 100) })}</p>}</div>
        <div className="rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line"><p className="text-sm text-ink-soft">{t("k_income")}</p><p className="mt-1 text-2xl font-bold tabular-nums">{money(tot.income)}</p></div>
        <div className="rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line"><p className="text-sm text-ink-soft">{t("k_expense")}</p><p className="mt-1 text-2xl font-bold tabular-nums">{money(tot.expenses)}</p></div>
        <div className="rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line"><p className="text-sm text-ink-soft">{t("owedToYou")}</p><p className="mt-1 text-2xl font-bold tabular-nums">{money(owed)}</p>{late > 0 && <p className="text-sm font-semibold text-bad">{t("ofWhichLate", { amount: money(late) })}</p>}</div>
      </section>

      {(tot.media_in > 0 || tot.media_out > 0) && (
        <section className="mt-6 rounded-[var(--radius-panel)] bg-sky/40 p-5 ring-1 ring-line" data-testid="media-summary">
          <h2 className="text-lg font-extrabold">{t("mediaTitle")}</h2>
          <p className="mt-1 text-sm text-ink-soft">{t("mediaExplain")}</p>
          <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-3 tabular-nums">
            <div><dt className="text-ink-soft">{t("mediaReceived")}</dt><dd className="text-lg font-bold">{money(tot.media_in)}</dd></div>
            <div><dt className="text-ink-soft">{t("mediaSpent")}</dt><dd className="text-lg font-bold">{money(tot.media_out)}</dd></div>
            <div><dt className="text-ink-soft">{t("mediaHeld")}</dt><dd className="text-lg font-bold" data-held={tot.media_in - tot.media_out}>{money(tot.media_in - tot.media_out)}</dd></div>
          </dl>
        </section>
      )}

      <div className="mt-8 grid gap-4 md:grid-cols-2 [&>*]:min-w-0">
        <Block dim="category" kind="income" title={t("incomeByCategory")} />
        <Block dim="category" kind="expense" title={t("expensesByCategory")} />
        <Block dim="contact" kind="income" title={t("incomeByClient")} />
        <Block dim="contact" kind="expense" title={t("expensesBySupplier")} />
      </div>
      <p className="mt-4 text-sm text-ink-soft">{t("reportsNote")}</p>
    </div>
  );
}
