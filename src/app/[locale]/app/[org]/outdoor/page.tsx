import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { OutdoorTabs } from "@/components/outdoor/vendor-tabs";
import { InventoryTable, type InvRow } from "@/components/outdoor/inventory-table";
import { SitesMap } from "@/components/outdoor/static-map";
import { buttonClass } from "@/components/ui/button";
import { hasOutdoor } from "@/lib/data/features";
import { getSiteTypes } from "@/lib/data/outdoor";
import { isoDay } from "@/lib/domain/outdoor";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

/** Outdoor company: inventory on a map and in a table, today's occupancy and what needs attention. */
export default async function OutdoorInventory({ params }: { params: Promise<{ locale: Locale; org: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  if (!(await hasOutdoor())) notFound();
  const manage = can("catalog.manage");
  const t = await getTranslations("outdoorBiz");
  const supabase = await createClient();
  const today = isoDay(new Date());
  const [{ data: sites }, { data: busy }, { count: pending }, { count: issues }, types] = await Promise.all([
    supabase.from("outdoor_sites").select("id, code, name, type_key, city, address, lat, lng, price_week, status, listed, slots, images").eq("org_id", ws.id).order("code").limit(5000),
    supabase.from("outdoor_bookings").select("site_id, slots, ends").eq("org_id", ws.id).neq("status", "cancelled").lte("starts", today).gte("ends", today),
    supabase.from("orders").select("id", { count: "exact", head: true }).eq("vendor_org_id", ws.id).eq("source", "outdoor").eq("status", "pending_vendor"),
    supabase.from("outdoor_issues").select("id", { count: "exact", head: true }).eq("org_id", ws.id).neq("status", "resolved"),
    getSiteTypes(),
  ]);
  const all = (sites ?? []) as (InvRow & { lat: string | null; lng: string | null })[];
  const used = new Map<string, number>();
  for (const b of busy ?? []) used.set(b.site_id, (used.get(b.site_id) ?? 0) + b.slots);
  const active = all.filter((s) => s.status === "active");
  const occupied = active.filter((s) => (used.get(s.id) ?? 0) >= s.slots).length;
  const rows: InvRow[] = all.map((s) => ({ ...s, today: (used.get(s.id) ?? 0) >= s.slots ? "busy" : (used.get(s.id) ?? 0) > 0 ? "part" : "free" }));
  const pins = all.filter((s) => s.lat && s.lng).map((s) => ({ id: s.id, lat: Number(s.lat), lng: Number(s.lng), label: s.code, title: s.name, state: (used.get(s.id) ?? 0) >= s.slots ? "busy" as const : "free" as const }));
  const kpis = [
    { k: t("kSites"), v: all.length, sub: t("kActive", { n: active.length }) },
    { k: t("kOccupancy"), v: active.length ? `${Math.round((occupied / active.length) * 100)}%` : "—", sub: t("kOccupied", { n: occupied, total: active.length }) },
    { k: t("kPending"), v: pending ?? 0, sub: t("kPendingSub"), href: `/app/${ws.slug}/orders` },
    { k: t("kIssues"), v: issues ?? 0, sub: t("kIssuesSub"), href: `/app/${ws.slug}/outdoor/issues` },
  ];
  return (
    <div className="mx-auto max-w-7xl">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-[clamp(1.8rem,4vw,2.4rem)] font-extrabold tracking-[-0.01em]">{t("title")}</h1><p className="text-ink-soft">{t("sub")}</p></div>
        {manage && <div className="flex gap-2"><Link href={`/app/${ws.slug}/outdoor/import`} className={buttonClass("quiet")}>{t("importBtn")}</Link><Link href={`/app/${ws.slug}/outdoor/new`} className={buttonClass("primary")}>{t("addSite")}</Link></div>}
      </div>
      <OutdoorTabs slug={ws.slug} active="" manage={manage} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((x) => {
          const body = <><p className="text-sm text-ink-soft">{x.k}</p><p className="mt-1 text-3xl font-extrabold">{x.v}</p><p className="text-sm text-ink-soft">{x.sub}</p></>;
          return x.href ? <Link key={x.k} href={x.href} className="rounded-[18px] bg-paper p-4 ring-1 ring-line hover:ring-ink">{body}</Link> : <div key={x.k} className="rounded-[18px] bg-paper p-4 ring-1 ring-line">{body}</div>;
        })}
      </div>
      {pins.length > 0 && <SitesMap pins={pins} links={Object.fromEntries(all.map((s) => [s.id, `/${locale}/app/${ws.slug}/outdoor/${s.id}`]))} className="mt-6 h-80 rounded-[20px] ring-1 ring-line" />}
      <div className="mt-6">
        {all.length === 0 ? (
          <div className="rounded-[20px] bg-cream p-6"><p className="font-bold">{t("emptyTitle")}</p><p className="mt-1 text-ink-soft">{t("emptyBody")}</p></div>
        ) : <InventoryTable rows={rows} slug={ws.slug} manage={manage} types={types} />}
      </div>
    </div>
  );
}
