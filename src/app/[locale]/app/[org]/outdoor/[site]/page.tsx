import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { OutdoorTabs } from "@/components/outdoor/vendor-tabs";
import { SiteForm, type SiteRow } from "@/components/outdoor/site-form";
import { IssueForm, SiteBookingForm } from "@/components/outdoor/booking-forms";
import { Notice } from "@/components/ui/notice";
import { SubmitButton } from "@/components/ui/submit-button";
import { cancelBooking, duplicateSite, setIssueStatus } from "@/lib/actions/outdoor";
import { hasOutdoor } from "@/lib/data/features";
import { getSiteTypes } from "@/lib/data/outdoor";
import { isoDay } from "@/lib/domain/outdoor";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Booking = { id: string; starts: string; ends: string; kind: string; status: string; slots: number; client_name: string | null; note: string | null; order_id: string | null };

/** One site: details and prices, its calendar (12 weeks), every booking, manual bookings/blocks, faults. */
export default async function SitePage({ params, searchParams }: { params: Promise<{ locale: Locale; org: string; site: string }>; searchParams: Promise<{ saved?: string; copied?: string }> }) {
  const { locale, org, site: id } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  if (!(await hasOutdoor()) || !/^[0-9a-f-]{36}$/.test(id)) notFound();
  const manage = can("catalog.manage");
  const t = await getTranslations("outdoorBiz");
  const format = await getFormatter();
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: s } = await supabase.from("outdoor_sites").select("*").eq("id", id).eq("org_id", ws.id).maybeSingle();
  if (!s) notFound();
  const today = isoDay(new Date());
  const [{ data: bookings }, { data: cal }, { data: issues }, { data: crew }, types] = await Promise.all([
    supabase.from("outdoor_bookings").select("id, starts, ends, kind, status, slots, client_name, note, order_id").eq("site_id", id).neq("status", "cancelled").gte("ends", today).order("starts").limit(200),
    supabase.rpc("outdoor_calendar", { p_site: id, p_from: today, p_days: 84 }),
    supabase.from("outdoor_issues").select("id, kind, title, status, created_at").eq("site_id", id).order("created_at", { ascending: false }).limit(20),
    supabase.from("memberships").select("user_id, profiles(full_name, email)").eq("org_id", ws.id),
    getSiteTypes(),
  ]);
  const days = (cal ?? []) as { day: string; free: number; total: number }[];
  const d = (x: string) => format.dateTime(new Date(`${x}T00:00:00Z`), { day: "numeric", month: "short", timeZone: "UTC" });
  const crewList = ((crew ?? []) as unknown as { user_id: string; profiles: { full_name: string | null; email: string } | null }[]).map((m) => ({ id: m.user_id, name: m.profiles?.full_name ?? m.profiles?.email ?? "" }));
  const card = "rounded-[20px] bg-paper p-5 ring-1 ring-line";
  return (
    <div className="mx-auto max-w-5xl">
      <Link href={`/app/${ws.slug}/outdoor`} className="text-sm font-semibold text-ink-soft hover:text-ink">{t("title")}</Link>
      <div className="mt-1 mb-4 flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-[clamp(1.6rem,4vw,2.2rem)] font-extrabold tracking-[-0.01em]"><span className="me-2 font-mono text-lg text-ink-soft">{s.code}</span>{s.address ?? s.name}</h1>
        {manage && <form action={duplicateSite}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="slug" value={ws.slug} /><SubmitButton variant="quiet">{t("duplicate")}</SubmitButton></form>}
      </div>
      <OutdoorTabs slug={ws.slug} active="" manage={manage} />
      {sp.saved && <div className="mb-4"><Notice tone="ok">{t("saved")}</Notice></div>}
      {sp.copied && <div className="mb-4"><Notice tone="ok">{t("copied")}</Notice></div>}

      <section className={`${card} mb-6`}>
        <h2 className="mb-3 text-lg font-extrabold">{t("next12")}</h2>
        <div className="grid grid-cols-[repeat(42,minmax(0,1fr))] gap-[2px] sm:grid-cols-[repeat(84,minmax(0,1fr))]" data-testid="site-calendar">
          {days.map((x) => <span key={x.day} title={`${x.day}: ${x.total - x.free}/${x.total}`} className={`h-8 rounded-[2px] ${x.free <= 0 ? "bg-ink" : x.free < x.total ? "bg-tunnel/40" : "bg-tunnel-tint"}`} />)}
        </div>
        <p className="mt-2 text-xs text-ink-soft">{t("calLegend")}</p>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className={card}>
          <h2 className="mb-3 text-lg font-extrabold">{t("bookings")}</h2>
          {(bookings ?? []).length === 0 ? <p className="text-ink-soft">{t("noBookings")}</p> : (
            <ul className="mb-4 divide-y divide-line">
              {((bookings ?? []) as Booking[]).map((b) => (
                <li key={b.id} className="flex items-center justify-between gap-3 py-2.5 text-[0.95rem]" data-testid="booking-row">
                  <span className="min-w-0"><span className="font-semibold">{d(b.starts)} — {d(b.ends)}</span>
                    <span className="block truncate text-sm text-ink-soft">{t(`kind_${b.kind}`)}{b.status === "held" ? ` · ${t("held")}` : ""}{b.client_name ? ` · ${b.client_name}` : ""}{b.slots > 1 && s.slots > 1 ? ` · ${b.slots}/${s.slots}` : ""}</span></span>
                  {b.order_id ? <Link href={`/app/${ws.slug}/orders/${b.order_id}`} className="shrink-0 text-sm font-semibold text-tunnel">{t("openOrder")}</Link>
                    : manage && <form action={cancelBooking}><input type="hidden" name="id" value={b.id} /><SubmitButton variant="quiet" size="sm">{t("cancel")}</SubmitButton></form>}
                </li>
              ))}
            </ul>
          )}
          {manage && <SiteBookingForm siteId={s.id} />}
        </section>
        <section className={card}>
          <h2 className="mb-3 text-lg font-extrabold">{t("tabIssues")}</h2>
          {(issues ?? []).length > 0 && (
            <ul className="mb-4 divide-y divide-line">
              {(issues ?? []).map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span><span className="font-semibold">{i.title}</span><span className="block text-sm text-ink-soft">{t(`ik_${i.kind}`)} · {t(`is_${i.status}`)}</span></span>
                  {i.status !== "resolved" && <form action={setIssueStatus}><input type="hidden" name="id" value={i.id} /><input type="hidden" name="status" value="resolved" /><SubmitButton variant="quiet" size="sm">{t("resolve")}</SubmitButton></form>}
                </li>
              ))}
            </ul>
          )}
          <IssueForm orgId={ws.id} sites={[]} crew={crewList} siteId={s.id} />
        </section>
      </div>

      {manage && <div className="mt-6"><SiteForm orgId={ws.id} slug={ws.slug} types={types} site={{ ...(s as SiteRow), lat: s.lat === null ? null : Number(s.lat), lng: s.lng === null ? null : Number(s.lng) }} /></div>}
    </div>
  );
}
