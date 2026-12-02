import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { Notice } from "@/components/ui/notice";
import { getCategoryTree } from "@/lib/data/catalog";
import { shekel } from "@/lib/domain/pricing";
import { requireStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

const PERIODS = { "30": 30, "90": 90, "365": 365, all: 0 } as const;
type Period = keyof typeof PERIODS;
type Row = { id: string; number: string; status: string; subtotal: number; commission: number; created_at: string; vendor_org_id: string; buyer_org_id: string;
  order_items: { category_id: string; price: number }[] };
const CLOSED_LOST = new Set(["declined", "cancelled"]);

/** Marketplace transactions and TUNNEL's commission, computed from real orders (staff can read all orders under RLS). */
export default async function Revenue({ params, searchParams }: { params: Promise<{ locale: Locale }>; searchParams: Promise<{ p?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireStaff(locale, ["admin", "finance"]);
  const t = await getTranslations("revenue");
  const format = await getFormatter();
  const p = ((await searchParams).p ?? "90") as Period;
  const period: Period = p in PERIODS ? p : "90";
  const supabase = await createClient();
  let q = supabase.from("orders").select("id,number,status,subtotal,commission,created_at,vendor_org_id,buyer_org_id,order_items(category_id,price)").order("created_at", { ascending: false }).limit(5000);
  if (PERIODS[period]) q = q.gte("created_at", new Date(Date.now() - PERIODS[period] * 864e5).toISOString());
  const [{ data, error }, tree] = await Promise.all([q.returns<Row[]>(), getCategoryTree()]);
  const rows = data ?? [];
  const live = rows.filter((o) => !CLOSED_LOST.has(o.status));
  const done = rows.filter((o) => o.status === "completed");
  const sum = (list: Row[], k: "subtotal" | "commission") => list.reduce((n, o) => n + o[k], 0);
  const money = (n: number) => shekel(n, locale);

  // top-level category of every item
  const top = new Map<string, { id: string; name: string }>();
  for (const c of tree) {
    const name = c[`name_${locale}` as const];
    top.set(c.id, { id: c.id, name });
    for (const ch of c.children) top.set(ch.id, { id: c.id, name });
  }
  const byCat = new Map<string, { name: string; gross: number; orders: Set<string> }>();
  for (const o of live) for (const it of o.order_items) {
    const c = top.get(it.category_id) ?? { id: "other", name: "—" };
    const e = byCat.get(c.id) ?? { name: c.name, gross: 0, orders: new Set<string>() };
    e.gross += it.price; e.orders.add(o.id); byCat.set(c.id, e);
  }
  const byVendor = new Map<string, { gross: number; commission: number; orders: number }>();
  for (const o of live) {
    const e = byVendor.get(o.vendor_org_id) ?? { gross: 0, commission: 0, orders: 0 };
    e.gross += o.subtotal; e.commission += o.commission; e.orders += 1; byVendor.set(o.vendor_org_id, e);
  }
  const ids = [...new Set(rows.flatMap((o) => [o.vendor_org_id, o.buyer_org_id]))];
  const { data: names } = ids.length ? await supabase.rpc("org_display_names", { p_ids: ids }) : { data: [] };
  const name = new Map(((names ?? []) as { id: string; name: string }[]).map((n) => [n.id, n.name]));
  const vendors = [...byVendor].sort((a, b) => b[1].gross - a[1].gross).slice(0, 10);
  const cats = [...byCat.values()].sort((a, b) => b.gross - a.gross);

  const kpis = [
    { label: t("gmv"), value: money(sum(live, "subtotal")), hint: t("gmvHint") },
    { label: t("commissionEarned"), value: money(sum(done, "commission")), hint: t("commissionEarnedHint") },
    { label: t("commissionPipeline"), value: money(sum(live, "commission") - sum(done, "commission")), hint: t("commissionPipelineHint") },
    { label: t("ordersCompleted"), value: String(done.length), hint: t("ofTotal", { total: rows.length }) },
    { label: t("ordersLost"), value: String(rows.length - live.length), hint: rows.length ? t("lostRate", { pct: Math.round((100 * (rows.length - live.length)) / rows.length) }) : "—" },
    { label: t("activeVendors"), value: String(byVendor.size), hint: t("activeBuyers", { n: new Set(live.map((o) => o.buyer_org_id)).size }) },
  ];

  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="text-[2.2rem] font-black leading-tight">{t("title")}</h1>
      <p className="mt-1 max-w-[70ch] text-ink-soft">{t("intro")}</p>
      <nav aria-label={t("period")} className="mt-5 flex flex-wrap gap-2">
        {(Object.keys(PERIODS) as Period[]).map((k) => (
          <Link key={k} href={`/admin/revenue?p=${k}`} aria-current={k === period ? "page" : undefined}
            className={`inline-flex h-10 items-center rounded-full px-4 font-semibold ${k === period ? "bg-ink text-paper" : "bg-canvas ring-1 ring-line hover:ring-ink"}`}>{t(`p_${k}`)}</Link>
        ))}
      </nav>
      {error && <div className="mt-6"><Notice tone="bad">{t("error")}</Notice></div>}

      <dl className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {kpis.map((k) => (
          <div key={k.label} className="rounded-[20px] bg-paper p-5 ring-1 ring-line">
            <dt className="text-sm font-semibold text-ink-soft">{k.label}</dt>
            <dd className="mt-1 text-3xl font-black tabular-nums">{k.value}</dd>
            <dd className="mt-1 text-sm text-ink-soft">{k.hint}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4"><Notice tone="warn">{t("paymentsNote")}</Notice></div>

      <div className="mt-10 grid gap-8 lg:grid-cols-2">
        <section aria-labelledby="by-cat">
          <h2 id="by-cat" className="text-xl font-extrabold">{t("byCategory")}</h2>
          {cats.length === 0 ? <p className="mt-3 text-ink-soft">{t("empty")}</p> : (
            <table className="mt-3 w-full text-[0.95rem]">
              <thead><tr className="border-b border-line text-start text-sm text-ink-soft"><th className="py-2 text-start font-semibold">{t("category")}</th><th className="py-2 text-end font-semibold">{t("orders")}</th><th className="py-2 text-end font-semibold">{t("gross")}</th></tr></thead>
              <tbody>{cats.map((c) => <tr key={c.name} className="border-b border-line"><td className="py-2">{c.name}</td><td className="py-2 text-end tabular-nums">{c.orders.size}</td><td className="py-2 text-end tabular-nums">{money(c.gross)}</td></tr>)}</tbody>
            </table>
          )}
        </section>
        <section aria-labelledby="by-vendor">
          <h2 id="by-vendor" className="text-xl font-extrabold">{t("byVendor")}</h2>
          {vendors.length === 0 ? <p className="mt-3 text-ink-soft">{t("empty")}</p> : (
            <table className="mt-3 w-full text-[0.95rem]">
              <thead><tr className="border-b border-line text-sm text-ink-soft"><th className="py-2 text-start font-semibold">{t("vendor")}</th><th className="py-2 text-end font-semibold">{t("gross")}</th><th className="py-2 text-end font-semibold">{t("commission")}</th></tr></thead>
              <tbody>{vendors.map(([id, v]) => <tr key={id} className="border-b border-line"><td className="py-2">{name.get(id) ?? "—"} <span className="text-sm text-ink-soft">({v.orders})</span></td><td className="py-2 text-end tabular-nums">{money(v.gross)}</td><td className="py-2 text-end tabular-nums">{money(v.commission)}</td></tr>)}</tbody>
            </table>
          )}
        </section>
      </div>

      <section aria-labelledby="recent" className="mt-10">
        <h2 id="recent" className="text-xl font-extrabold">{t("recent")}</h2>
        {rows.length === 0 ? <p className="mt-3 text-ink-soft">{t("empty")}</p> : (
          <ul className="mt-3 divide-y divide-line rounded-[20px] ring-1 ring-line">
            {rows.slice(0, 25).map((o) => (
              <li key={o.id} className="grid gap-1 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-4">
                <div className="min-w-0">
                  <p className="font-semibold"><span dir="ltr" className="tabular-nums">{o.number}</span> · {name.get(o.vendor_org_id) ?? "—"}</p>
                  <p className="text-sm text-ink-soft">{t("buyer", { name: name.get(o.buyer_org_id) ?? "—" })}</p>
                  <p className="text-sm text-ink-soft">{format.dateTime(new Date(o.created_at), { dateStyle: "medium" })} · {t(`s_${o.status}`)}</p>
                </div>
                <p className="text-sm tabular-nums sm:text-end"><span className="font-bold">{money(o.subtotal)}</span> · {t("commissionShort")} {money(o.commission)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
