import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { OutdoorTabs } from "@/components/outdoor/vendor-tabs";
import { hasOutdoor } from "@/lib/data/features";
import { addDays, isoDay } from "@/lib/domain/outdoor";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

const WEEKS = 16;

/** Occupancy calendar: every site × the next 16 weeks. Full, partly booked (screens) or free. */
export default async function OutdoorCalendar({ params, searchParams }: { params: Promise<{ locale: Locale; org: string }>; searchParams: Promise<{ city?: string; page?: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  if (!(await hasOutdoor())) notFound();
  const t = await getTranslations("outdoorBiz");
  const format = await getFormatter();
  const sp = await searchParams;
  const city = sp.city ?? "";
  const page = Math.max(0, Number(sp.page ?? 0) || 0);
  const PER = 150;
  const supabase = await createClient();
  const start = isoDay(new Date());
  const end = addDays(start, WEEKS * 7 - 1);
  let q = supabase.from("outdoor_sites").select("id, code, name, city, slots", { count: "exact" }).eq("org_id", ws.id).neq("status", "retired").order("city").order("code").range(page * PER, page * PER + PER - 1);
  if (city) q = q.eq("city", city);
  const [{ data: sites, count: total }, { data: bookings }, { data: cities }] = await Promise.all([
    q,
    supabase.from("outdoor_bookings").select("site_id, starts, ends, slots, kind").eq("org_id", ws.id).neq("status", "cancelled").lte("starts", end).gte("ends", start).limit(20000),
    supabase.from("outdoor_sites").select("city").eq("org_id", ws.id),
  ]);
  const weeks = Array.from({ length: WEEKS }, (_, i) => addDays(start, i * 7));
  const by = new Map<string, { starts: string; ends: string; slots: number; kind: string }[]>();
  for (const b of bookings ?? []) by.set(b.site_id, [...(by.get(b.site_id) ?? []), b]);
  // share of the week's site-days taken, 0..1
  const load = (siteId: string, slots: number, w: string) => {
    const list = by.get(siteId) ?? []; let used = 0;
    for (let d = 0; d < 7; d++) { const day = addDays(w, d); used += Math.min(slots, list.filter((b) => b.starts <= day && b.ends >= day).reduce((a, b) => a + b.slots, 0)); }
    return used / (7 * slots);
  };
  const all = sites ?? [];
  const cityList = [...new Set((cities ?? []).map((c) => c.city))].sort();
  const weekTotals = weeks.map((w) => (all.length ? all.reduce((a, s) => a + load(s.id, s.slots, w), 0) / all.length : 0));
  return (
    <div className="mx-auto max-w-7xl">
      <h1 className="mb-4 text-[clamp(1.8rem,4vw,2.4rem)] font-extrabold tracking-[-0.01em]">{t("tabCalendar")}</h1>
      <OutdoorTabs slug={ws.slug} active="/calendar" manage={can("catalog.manage")} />
      <div className="mb-4 flex flex-wrap gap-2">
        {["", ...cityList].map((c) => (
          <Link key={c || "all"} href={`/app/${ws.slug}/outdoor/calendar${c ? `?city=${encodeURIComponent(c)}` : ""}`} aria-current={city === c ? "page" : undefined}
            className={`rounded-full px-3.5 py-1.5 text-sm font-semibold ring-1 ${city === c ? "bg-ink text-paper ring-ink" : "ring-line hover:ring-ink"}`}>{c || t("allCities")}</Link>
        ))}
      </div>
      <div className="overflow-x-auto rounded-[18px] ring-1 ring-line">
        <table className="w-full min-w-[900px] border-collapse text-xs" data-testid="occupancy-grid">
          <thead>
            <tr className="bg-mist">
              <th className="sticky start-0 z-10 bg-mist p-2 text-start font-semibold">{t("site")}</th>
              {weeks.map((w, i) => <th key={w} className="p-1 text-center font-semibold"><span className="block">{format.dateTime(new Date(`${w}T00:00:00Z`), { day: "numeric", month: "numeric", timeZone: "UTC" })}</span><span className="block font-normal text-ink-soft">{Math.round(weekTotals[i] * 100)}%</span></th>)}
            </tr>
          </thead>
          <tbody>
            {all.map((s) => (
              <tr key={s.id} className="border-t border-line">
                <th className="sticky start-0 z-10 max-w-[220px] truncate bg-paper p-2 text-start font-normal"><Link href={`/app/${ws.slug}/outdoor/${s.id}`} className="hover:underline"><span className="font-mono">{s.code}</span> · {s.city}</Link></th>
                {weeks.map((w) => { const l = load(s.id, s.slots, w); return (
                  <td key={w} className="p-[3px]"><span title={`${Math.round(l * 100)}%`} className={`block h-7 rounded-[4px] ${l >= 0.999 ? "bg-ink" : l > 0 ? "bg-tunnel/45" : "bg-tunnel-tint"}`} /></td>
                ); })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-ink-soft">{t("gridLegend")}</p>
      {(total ?? 0) > PER && (
        <nav className="mt-4 flex flex-wrap items-center gap-2 text-sm" aria-label={t("pages")}>
          {Array.from({ length: Math.ceil((total ?? 0) / PER) }, (_, i) => (
            <Link key={i} href={`/app/${ws.slug}/outdoor/calendar?${city ? `city=${encodeURIComponent(city)}&` : ""}page=${i}`} aria-current={i === page ? "page" : undefined}
              className={`rounded-full px-3 py-1 ring-1 ${i === page ? "bg-ink text-paper ring-ink" : "ring-line"}`}>{i * PER + 1}–{Math.min((i + 1) * PER, total ?? 0)}</Link>
          ))}
        </nav>
      )}
    </div>
  );
}
