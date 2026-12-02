import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { hasOutdoor } from "@/lib/data/features";
import { isoDay } from "@/lib/domain/outdoor";
import { shekel } from "@/lib/domain/pricing";
import { getProfile, isStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

/** Super Admin oversight of TUNNEL Outdoor: companies, inventory, campaigns, GMV and the 10% commission. */
export default async function AdminOutdoor({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!(await hasOutdoor()) || !isStaff(await getProfile(), ["admin", "support", "finance"])) notFound();
  const t = await getTranslations("adminOutdoor");
  const to = await getTranslations("orders");
  const format = await getFormatter();
  const supabase = await createClient();
  const today = isoDay(new Date());
  const [{ data: sites }, { data: orders }, { data: camps }, { data: busy }] = await Promise.all([
    supabase.from("outdoor_sites").select("org_id, status, listed").limit(20000),
    supabase.from("orders").select("id, number, vendor_org_id, status, subtotal, commission, total, campaign_id, created_at").eq("source", "outdoor").order("created_at", { ascending: false }).limit(2000),
    supabase.from("outdoor_campaigns").select("id, name, starts, ends, created_at").order("created_at", { ascending: false }).limit(30),
    supabase.from("outdoor_bookings").select("org_id, site_id").neq("status", "cancelled").lte("starts", today).gte("ends", today).limit(20000),
  ]);
  const orgIds = [...new Set([...(sites ?? []).map((s) => s.org_id), ...(orders ?? []).map((o) => o.vendor_org_id)])];
  const { data: names } = await supabase.rpc("org_display_names", { p_ids: orgIds });
  const name = new Map(((names ?? []) as { id: string; name: string }[]).map((n) => [n.id, n.name]));
  const live = (orders ?? []).filter((o) => !["declined", "cancelled", "pending_vendor"].includes(o.status));
  const companies = orgIds.map((id) => {
    const ss = (sites ?? []).filter((s) => s.org_id === id); const os = live.filter((o) => o.vendor_org_id === id);
    const active = ss.filter((s) => s.status === "active").length; const occ = new Set((busy ?? []).filter((b) => b.org_id === id).map((b) => b.site_id)).size;
    return { id, sites: ss.length, active, listed: ss.filter((s) => s.listed && s.status === "active").length, occ: active ? occ / active : 0,
      pending: (orders ?? []).filter((o) => o.vendor_org_id === id && o.status === "pending_vendor").length, gmv: os.reduce((a, o) => a + o.subtotal, 0), commission: os.reduce((a, o) => a + o.commission, 0) };
  }).sort((a, b) => b.gmv - a.gmv);
  const sum = (k: "gmv" | "commission") => companies.reduce((a, c) => a + c[k], 0);
  const kpis = [[t("companies"), companies.length], [t("sites"), (sites ?? []).length], [t("campaigns"), new Set((orders ?? []).map((o) => o.campaign_id)).size], [t("gmv"), shekel(sum("gmv"), locale)], [t("commission"), shekel(sum("commission"), locale)], [t("pending"), (orders ?? []).filter((o) => o.status === "pending_vendor").length]];
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="text-[clamp(1.8rem,4vw,2.4rem)] font-extrabold tracking-[-0.01em]">{t("title")}</h1>
      <p className="mt-1 text-ink-soft">{t("sub")}</p>
      <div className="mt-6 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">{kpis.map(([k, v]) => <div key={String(k)} className="rounded-[18px] bg-paper p-4 ring-1 ring-line"><p className="text-sm text-ink-soft">{k}</p><p className="mt-1 text-2xl font-extrabold">{v}</p></div>)}</div>
      <h2 className="mb-3 mt-8 text-lg font-extrabold">{t("byCompany")}</h2>
      <div className="overflow-x-auto rounded-[18px] ring-1 ring-line">
        <table className="w-full min-w-[760px] text-sm" data-testid="admin-outdoor-companies"><thead className="bg-mist"><tr>{[t("company"), t("sites"), t("listed"), t("occupancyToday"), t("pending"), t("gmv"), t("commission")].map((h) => <th key={h} className="p-3 text-start font-semibold">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">{companies.map((c) => (
            <tr key={c.id}><td className="p-3 font-semibold">{name.get(c.id) ?? c.id.slice(0, 8)}</td><td className="p-3">{c.sites} <span className="text-ink-soft">({c.active})</span></td><td className="p-3">{c.listed}</td><td className="p-3">{Math.round(c.occ * 100)}%</td><td className="p-3">{c.pending}</td><td className="p-3">{shekel(c.gmv, locale)}</td><td className="p-3 font-semibold">{shekel(c.commission, locale)}</td></tr>
          ))}</tbody></table>
      </div>
      <p className="mt-2 text-xs text-ink-soft">{t("note")}</p>
      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <section><h2 className="mb-3 text-lg font-extrabold">{t("recentOrders")}</h2>
          <ul className="divide-y divide-line rounded-[18px] ring-1 ring-line">{(orders ?? []).slice(0, 12).map((o) => (
            <li key={o.id} className="flex items-center justify-between gap-3 p-3 text-sm"><span><span className="font-semibold">{o.number}</span> · {name.get(o.vendor_org_id)}<span className="block text-ink-soft">{to(`status_${o.status}`)} · {format.dateTime(new Date(o.created_at), { dateStyle: "short" })}</span></span><span className="text-end">{shekel(o.total, locale)}<span className="block text-xs text-ink-soft">{t("commissionShort", { v: shekel(o.commission, locale) })}</span></span></li>
          ))}</ul></section>
        <section><h2 className="mb-3 text-lg font-extrabold">{t("recentCampaigns")}</h2>
          <ul className="divide-y divide-line rounded-[18px] ring-1 ring-line">{(camps ?? []).map((c) => (
            <li key={c.id} className="p-3 text-sm"><Link href={`/outdoor/campaigns/${c.id}`} className="font-semibold hover:underline">{c.name}</Link><span className="block text-ink-soft">{c.starts} — {c.ends}</span></li>
          ))}</ul></section>
      </div>
    </div>
  );
}
