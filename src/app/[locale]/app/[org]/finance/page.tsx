import { israelToday } from "@/lib/domain/dates";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { hasFinanceCenter, hasPayments } from "@/lib/data/features";
import { FinanceNav } from "@/components/finance/nav";
import type { Locale } from "@/i18n/routing";
import { EntryForm } from "@/components/biz/forms";
import { Notice, StatusPill } from "@/components/ui/notice";
import { deleteEntry } from "@/lib/actions/biz";
import { FINANCE_CATEGORIES, contactLabel, getContactOptions, getProjectOptions } from "@/lib/data/biz";
import { minutesFmt, shekelFmt } from "@/lib/domain/documents";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Month = { month: string; income: number; expenses: number; profit: number };
type Entry = { id: string; kind: "income" | "expense"; amount: number; vat: number; entry_date: string; category: string; description: string | null; source: string; is_media?: boolean; contacts: { name: string } | null; projects: { title: string } | null };
type Prof = { project_id: string; title: string; status: string; budget: number | null; income: number; expenses: number; profit: number; minutes: number };

const PERIODS = { "3": 3, "6": 6, "12": 12 } as const;

export default async function FinancePage({ params, searchParams }: { params: Promise<{ locale: Locale; org: string }>; searchParams: Promise<{ months?: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  const t = await getTranslations("biz");
  const format = await getFormatter();
  if (!can("finance.view")) return <Notice tone="warn">{t("noAccess")}</Notice>;
  const m = (await searchParams).months;
  const months = PERIODS[(m ?? "6") as keyof typeof PERIODS] ?? 6;
  // the period ends today in Israel (entries are dated in local time)
  const to = israelToday();
  const [y, mo] = to.split("-").map(Number);
  const from = new Date(Date.UTC(y, mo - 1 - months + 1, 1)).toISOString().slice(0, 10);
  const supabase = await createClient();
  const center = await hasFinanceCenter();
  const [sum, entries, prof, contacts, projects] = await Promise.all([
    supabase.rpc("finance_summary", { p_org: ws.id, p_from: from, p_to: to }),
    supabase.from("finance_entries").select(`id,kind,amount,vat,entry_date,category,description,source,${center ? "is_media," : ""}contacts(name),projects(title)`)
      .eq("org_id", ws.id).gte("entry_date", from).order("entry_date", { ascending: false }).order("created_at", { ascending: false }).limit(300),
    supabase.rpc("project_profitability", { p_org: ws.id }),
    can("clients.view") ? getContactOptions(ws.id) : Promise.resolve([]),
    getProjectOptions(ws.id),
  ]);
  const byMonth = new Map(((sum.data ?? []) as Month[]).map((r) => [r.month.slice(0, 7), r]));
  const series = Array.from({ length: months }, (_, i) => {
    const d = new Date(Date.UTC(y, mo - 1 - months + 1 + i, 1));
    const key = d.toISOString().slice(0, 7);
    const r = byMonth.get(key);
    return { key, label: format.dateTime(d, { month: "short", timeZone: "UTC" }), income: Number(r?.income ?? 0), expenses: Number(r?.expenses ?? 0) };
  });
  const totalIn = series.reduce((s, r) => s + r.income, 0);
  const totalOut = series.reduce((s, r) => s + r.expenses, 0);
  const profit = totalIn - totalOut;
  const margin = totalIn ? Math.round((profit / totalIn) * 100) : null;
  const max = Math.max(1, ...series.flatMap((r) => [r.income, r.expenses]));
  const rows = (entries.data ?? []) as unknown as Entry[];
  const tf = center ? await getTranslations("fin") : null;
  const byCat = Object.entries(rows.filter((r) => r.kind === "expense" && !r.is_media).reduce<Record<string, number>>((a, r) => ({ ...a, [r.category]: (a[r.category] ?? 0) + r.amount }), {}))
    .sort((a, b) => b[1] - a[1]);
  const profRows = ((prof.data ?? []) as Prof[]).filter((p) => p.income || p.expenses || p.minutes);
  const money = (a: number) => shekelFmt(a, locale);
  const tab = (on: boolean) => `inline-flex h-9 items-center rounded-full px-4 text-sm font-semibold ${on ? "bg-tunnel text-paper" : "hover:bg-ink/5"}`;
  const base = `/app/${ws.slug}/finance`;

  return (
    <div className="mx-auto max-w-7xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="display text-4xl text-tunnel [overflow-wrap:anywhere] sm:text-5xl">{t("financeTitle")}</h1>
        <nav className="flex gap-1" aria-label={t("period")}>
          {Object.keys(PERIODS).map((k) => <Link key={k} href={`${base}?months=${k}`} className={tab(Number(k) === months)}>{t("lastMonths", { n: Number(k) })}</Link>)}
        </nav>
      </div>
      <p className="mt-3 max-w-[70ch] text-ink-soft">{t("financeIntro")}</p>
      {center && <FinanceNav slug={ws.slug} active="overview" />}
      {(await hasPayments()) && <Link href={`${base}/settlements`} className="mt-3 inline-block font-semibold text-tunnel underline">{(await getTranslations("pay"))("ledgerTitle")}</Link>}

      <section className="mt-8 grid gap-6 rounded-[var(--radius-panel)] bg-tunnel p-6 text-paper lg:grid-cols-[18rem_1fr] lg:p-8 [&>*]:min-w-0">
        <div className="grid content-between gap-6">
          <div>
            <p className="text-paper/70">{t("netProfit")}</p>
            <p className={`mt-1 text-4xl font-extrabold tabular-nums sm:text-5xl ${profit < 0 ? "text-[#ffb4ab]" : ""}`}>{money(profit)}</p>
            {margin !== null && <p className="mt-1 text-paper/70">{t("margin", { pct: margin })}</p>}
          </div>
          <dl className="grid grid-cols-2 gap-4 text-sm">
            <div><dt className="flex items-center gap-2 text-paper/70"><span className="size-2.5 rounded-full bg-paper" />{t("income")}</dt><dd className="mt-0.5 text-lg font-bold tabular-nums">{money(totalIn)}</dd></div>
            <div><dt className="flex items-center gap-2 text-paper/70"><span className="size-2.5 rounded-full bg-[#8f97e3]" />{t("expense")}</dt><dd className="mt-0.5 text-lg font-bold tabular-nums">{money(totalOut)}</dd></div>
          </dl>
        </div>
        <figure aria-label={t("chartLabel")}>
          <div className="flex h-56 items-end gap-2 border-b border-paper/25 sm:gap-4" role="img" aria-label={series.map((r) => `${r.label}: ${t("income")} ${money(r.income)}, ${t("expense")} ${money(r.expenses)}`).join("; ")}>
            {series.map((r) => (
              <div key={r.key} className="flex h-full flex-1 items-end justify-center gap-1" title={`${r.label} · ${money(r.income)} / ${money(r.expenses)}`}>
                <span className="w-full max-w-7 rounded-t-[6px] bg-paper" style={{ height: `${Math.max((r.income / max) * 100, r.income ? 2 : 0)}%` }} />
                <span className="w-full max-w-7 rounded-t-[6px] bg-[#8f97e3]" style={{ height: `${Math.max((r.expenses / max) * 100, r.expenses ? 2 : 0)}%` }} />
              </div>
            ))}
          </div>
          <figcaption className="mt-2 flex gap-2 text-center text-xs text-paper/70 sm:gap-4">{series.map((r) => <span key={r.key} className="flex-1">{r.label}</span>)}</figcaption>
        </figure>
      </section>

      <div className="mt-12 grid gap-12 lg:grid-cols-[1fr_24rem]">
        <section aria-labelledby="entries">
          <h2 id="entries" className="text-2xl font-extrabold">{t("entriesTitle")}</h2>
          {rows.length === 0 ? <p className="mt-4 text-ink-soft">{t("noEntries")}</p> : (
            <ul className="mt-4 divide-y divide-line border-y border-line">
              {rows.map((e) => (
                <li key={e.id} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-0.5 py-3">
                  <span className="min-w-0">
                    <span className="font-semibold">{e.description || t(`cat_${e.category}`)}</span>
                    {e.source === "marketplace" && <span className="ms-2 align-middle"><StatusPill status="pending">TUNNEL</StatusPill></span>}
                    {tf && e.source !== "manual" && e.source !== "marketplace" && <span className="ms-2 rounded-full bg-ink/5 px-2 py-0.5 align-middle text-xs">{tf(`src_${e.source}`)}</span>}
                    {tf && e.is_media && <span className="ms-2 rounded-full bg-sky px-2 py-0.5 align-middle text-xs text-tunnel">{tf("media")}</span>}
                    <span className="block truncate text-sm text-ink-soft">
                      {format.dateTime(new Date(e.entry_date), { day: "numeric", month: "short" })} · {t(`cat_${e.category}`)}{e.contacts && ` · ${e.contacts.name}`}{e.projects && ` · ${e.projects.title}`}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className={`font-bold tabular-nums ${e.kind === "income" ? "text-ok" : "text-ink"}`}>{e.kind === "income" ? "+" : "−"}{money(e.amount)}</span>
                    {can("finance.manage") && e.source === "manual" && (
                      <form action={deleteEntry}><input type="hidden" name="id" value={e.id} />
                        <button aria-label={t("delete")} className="grid size-8 place-items-center rounded-full text-bad hover:bg-bad/8">×</button></form>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-sm text-ink-soft">{t("amountsNet")}</p>
        </section>

        <aside className="grid content-start gap-10">
          {can("finance.manage") && (
            <section aria-labelledby="add">
              <h2 id="add" className="text-2xl font-extrabold">{t("addEntry")}</h2>
              <div className="mt-4"><EntryForm media={center} orgId={ws.id} categories={FINANCE_CATEGORIES} contacts={contacts.map((c) => ({ id: c.id, label: contactLabel(c) }))} projects={projects.map((p) => ({ id: p.id, label: p.title }))} /></div>
            </section>
          )}
          {byCat.length > 0 && (
            <section aria-labelledby="cats">
              <h2 id="cats" className="text-lg font-extrabold">{t("expensesByCategory")}</h2>
              <ul className="mt-3 grid gap-2.5">
                {byCat.map(([c, a]) => (
                  <li key={c}>
                    <div className="flex justify-between text-sm"><span>{t(`cat_${c}`)}</span><span className="tabular-nums">{money(a)}</span></div>
                    <div className="mt-1 h-1.5 rounded-full bg-line"><div className="h-full rounded-full bg-tunnel" style={{ width: `${(a / byCat[0][1]) * 100}%` }} /></div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>

      <section aria-labelledby="prof" className="mt-14">
        <h2 id="prof" className="text-2xl font-extrabold">{t("profitabilityTitle")}</h2>
        <p className="mt-1 text-sm text-ink-soft">{t("profitabilityHint")}</p>
        {profRows.length === 0 ? <p className="mt-4 text-ink-soft">{t("noProfitability")}</p> : (
          <>
          <ul className="mt-4 grid gap-3 sm:hidden">
            {profRows.map((p) => (
              <li key={p.project_id} className="rounded-[var(--radius-panel)] bg-sheet p-4 ring-1 ring-line">
                <Link href={`/app/${ws.slug}/projects/${p.project_id}`} className="font-bold text-tunnel hover:underline">{p.title}</Link>
                <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm tabular-nums">
                  <dt className="text-ink-soft">{t("income")}</dt><dd className="text-end">{money(p.income)}</dd>
                  <dt className="text-ink-soft">{t("expense")}</dt><dd className="text-end">{money(p.expenses)}</dd>
                  <dt className="font-semibold">{t("profit")}</dt><dd className={`text-end font-bold ${p.profit < 0 ? "text-bad" : "text-ok"}`}>{money(p.profit)}</dd>
                  <dt className="text-ink-soft">{t("budget")}</dt><dd className="text-end text-ink-soft">{p.budget != null ? money(p.budget) : "—"}</dd>
                  <dt className="text-ink-soft">{t("timeLogged")}</dt><dd className="text-end text-ink-soft">{minutesFmt(Number(p.minutes))}</dd>
                </dl>
              </li>
            ))}
          </ul>
          <div className="mt-4 hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[40rem]">
              <thead className="border-b border-line text-sm text-ink-soft">
                <tr>{["project", "income", "expense", "profit", "budget", "timeLogged"].map((h) => <th key={h} className={`py-2 font-medium ${h === "project" ? "text-start" : "text-end"}`}>{t(h)}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-line tabular-nums">
                {profRows.map((p) => (
                  <tr key={p.project_id}>
                    <td className="py-3"><Link href={`/app/${ws.slug}/projects/${p.project_id}`} className="font-semibold text-tunnel hover:underline">{p.title}</Link></td>
                    <td className="py-3 text-end">{money(p.income)}</td><td className="py-3 text-end">{money(p.expenses)}</td>
                    <td className={`py-3 text-end font-bold ${p.profit < 0 ? "text-bad" : "text-ok"}`}>{money(p.profit)}</td>
                    <td className="py-3 text-end text-ink-soft">{p.budget != null ? money(p.budget) : "—"}</td>
                    <td className="py-3 text-end text-ink-soft">{minutesFmt(Number(p.minutes))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </section>
    </div>
  );
}
