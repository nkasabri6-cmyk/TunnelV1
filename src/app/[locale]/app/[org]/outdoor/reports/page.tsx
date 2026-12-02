import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { OutdoorTabs } from "@/components/outdoor/vendor-tabs";
import { hasOutdoor } from "@/lib/data/features";
import { addDays, daysBetween, isoDay } from "@/lib/domain/outdoor";
import { shekel } from "@/lib/domain/pricing";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

const PERIODS = { past30: [-30, -1], past90: [-90, -1], next30: [0, 29], next90: [0, 89], year: [-365, -1] } as const;
type Sel = { site_id: string; starts: string; ends: string };

/**
 * Revenue, occupancy and profitability per site and per city for a period.
 * Revenue from TUNNEL campaigns is spread over the days it runs; manual bookings count toward occupancy (their price is not in TUNNEL).
 */
export default async function OutdoorReports({ params, searchParams }: { params: Promise<{ locale: Locale; org: string }>; searchParams: Promise<{ p?: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  if (!(await hasOutdoor()) || !(can("catalog.manage") || can("finance.view"))) notFound();
  const t = await getTranslations("outdoorBiz");
  const pk = ((await searchParams).p ?? "next90") as keyof typeof PERIODS;
  const [a, b] = PERIODS[pk] ?? PERIODS.next90;
  const today = isoDay(new Date());
  const from = addDays(today, a), to = addDays(today, b), span = daysBetween(from, to);
  const supabase = await createClient();
  const [{ data: sites }, { data: bookings }, { data: orders }] = await Promise.all([
    supabase.from("outdoor_sites").select("id, code, city, address, slots, monthly_cost, status").eq("org_id", ws.id).neq("status", "retired").limit(5000),
    supabase.from("outdoor_bookings").select("site_id, starts, ends, slots").eq("org_id", ws.id).neq("status", "cancelled").lte("starts", to).gte("ends", from).limit(50000),
    supabase.from("orders").select("status, commission, order_items(price, selection)").eq("vendor_org_id", ws.id).eq("source", "outdoor").not("status", "in", "(declined,cancelled)").limit(5000),
  ]);
  const overlap = (s: string, e: string) => Math.max(0, daysBetween(s > from ? s : from, e < to ? e : to));
  const rev = new Map<string, number>(); let pipeline = 0; let future = 0; let commission = 0;
  for (const o of orders ?? []) {
    for (const i of (o.order_items ?? []) as { price: number; selection: Sel }[]) {
      const sel = i.selection; const len = daysBetween(sel.starts, sel.ends); const part = overlap(sel.starts, sel.ends) / len;
      if (o.status === "pending_vendor") { pipeline += i.price; continue; }
      rev.set(sel.site_id, (rev.get(sel.site_id) ?? 0) + i.price * part);
      if (sel.starts > today) future += i.price;
    }
    if (o.status !== "pending_vendor") commission += o.commission;
  }
  const used = new Map<string, number>();
  for (const x of bookings ?? []) used.set(x.site_id, (used.get(x.site_id) ?? 0) + overlap(x.starts, x.ends) * x.slots);
  const rows = (sites ?? []).map((s) => {
    const occ = Math.min(1, (used.get(s.id) ?? 0) / (span * s.slots)); const r = rev.get(s.id) ?? 0; const cost = s.monthly_cost * span / 30;
    return { ...s, occ, rev: r, cost, profit: r - cost };
  }).sort((x, y) => y.rev - x.rev || y.occ - x.occ);
  const cities = [...new Set(rows.map((r) => r.city))].map((c) => { const rs = rows.filter((r) => r.city === c); return { city: c, n: rs.length, occ: rs.reduce((a2, r) => a2 + r.occ, 0) / rs.length, rev: rs.reduce((a2, r) => a2 + r.rev, 0), profit: rs.reduce((a2, r) => a2 + r.profit, 0) }; }).sort((x, y) => y.rev - x.rev);
  const totRev = rows.reduce((x, r) => x + r.rev, 0); const totCost = rows.reduce((x, r) => x + r.cost, 0);
  const avgOcc = rows.length ? rows.reduce((x, r) => x + r.occ, 0) / rows.length : 0;
  const m = (v: number) => shekel(Math.round(v), locale);
  const kpi = [[t("rRevenue"), m(totRev)], [t("rOccupancy"), `${Math.round(avgOcc * 100)}%`], [t("rProfit"), m(totRev - totCost)], [t("rFuture"), m(future)], [t("rPipeline"), m(pipeline)], [t("rCommission"), m(commission)]];
  return (
    <div className="mx-auto max-w-7xl">
      <h1 className="mb-4 text-[clamp(1.8rem,4vw,2.4rem)] font-extrabold tracking-[-0.01em]">{t("tabReports")}</h1>
      <OutdoorTabs slug={ws.slug} active="/reports" manage={can("catalog.manage")} />
      <div className="mb-5 flex flex-wrap gap-2">
        {Object.keys(PERIODS).map((p) => <Link key={p} href={`/app/${ws.slug}/outdoor/reports?p=${p}`} aria-current={pk === p ? "page" : undefined} className={`rounded-full px-3.5 py-1.5 text-sm font-semibold ring-1 ${pk === p ? "bg-ink text-paper ring-ink" : "ring-line hover:ring-ink"}`}>{t(`p_${p}`)}</Link>)}
      </div>
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6" data-testid="report-kpis">
        {kpi.map(([k, v]) => <div key={k} className="rounded-[18px] bg-paper p-4 ring-1 ring-line"><p className="text-sm text-ink-soft">{k}</p><p className="mt-1 text-2xl font-extrabold">{v}</p></div>)}
      </div>
      <p className="mt-2 text-xs text-ink-soft">{t("reportNote")}</p>
      <h2 className="mb-3 mt-8 text-lg font-extrabold">{t("byCity")}</h2>
      <Table head={[t("city"), t("sitesCol"), t("rOccupancy"), t("rRevenue"), t("rProfit")]} rows={cities.map((c) => [c.city, String(c.n), <Bar key="o" v={c.occ} />, m(c.rev), m(c.profit)])} />
      <h2 className="mb-3 mt-8 text-lg font-extrabold">{t("bySite")}</h2>
      <Table head={[t("code"), t("site"), t("rOccupancy"), t("rRevenue"), t("rCost"), t("rProfit")]} rows={rows.map((r) => [<Link key="c" href={`/app/${ws.slug}/outdoor/${r.id}`} className="font-mono hover:underline">{r.code}</Link>, `${r.address ?? ""} ${r.city}`, <Bar key="o" v={r.occ} />, m(r.rev), m(r.cost), <span key="p" className={r.profit < 0 ? "text-wine" : ""}>{m(r.profit)}</span>])} />
    </div>
  );
}

function Bar({ v }: { v: number }) {
  return <span className="flex items-center gap-2"><span className="h-2 w-24 overflow-hidden rounded-full bg-mist"><span className="block h-full rounded-full bg-tunnel" style={{ width: `${Math.round(v * 100)}%` }} /></span>{Math.round(v * 100)}%</span>;
}
function Table({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) {
  return (
    <div className="overflow-x-auto rounded-[18px] ring-1 ring-line">
      <table className="w-full min-w-[640px] text-sm"><thead className="bg-mist"><tr>{head.map((h) => <th key={h} className="p-3 text-start font-semibold">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-line">{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="p-3">{c}</td>)}</tr>)}</tbody></table>
    </div>
  );
}
