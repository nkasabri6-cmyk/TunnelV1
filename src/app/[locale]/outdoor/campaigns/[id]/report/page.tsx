import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { Wordmark } from "@/components/brand/logo";
import { PrintButton } from "@/components/outdoor/print-button";
import { SitesMap } from "@/components/outdoor/static-map";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { robots: { index: false } };

type Sel = { site_id: string; code: string; city: string; starts: string; ends: string; days: number };

/**
 * Proof-of-posting report: a branded A4 document (save as PDF from the print dialog).
 * Shows only photos the company approved and play reports with their real source (manual reports are marked unverified).
 */
export default async function PopReport({ params }: { params: Promise<{ locale: Locale; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const me = await requireProfile(locale, `/outdoor/campaigns/${id}/report`);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const t = await getTranslations("popReport");
  const format = await getFormatter();
  const supabase = await createClient();
  const { data: c } = await supabase.from("outdoor_campaigns").select("id, name, starts, ends, buyer_org_id").eq("id", id).maybeSingle();
  if (!c) notFound();
  const { data: ords } = await supabase.from("orders").select("id, number, status, vendor_org_id, order_items(title, selection)").eq("campaign_id", id).not("status", "in", "(declined,cancelled)");
  const orders = (ords ?? []) as unknown as { id: string; number: string; status: string; vendor_org_id: string; order_items: { title: string; selection: Sel }[] }[];
  const oids = orders.map((o) => o.id);
  const none = ["00000000-0000-0000-0000-000000000000"];
  const [{ data: photos }, { data: plays }, { data: names }, { data: sites }] = await Promise.all([
    supabase.from("outdoor_pop_photos").select("file_id, site_id, kind, reviewed_at").in("order_id", oids.length ? oids : none).eq("status", "approved"),
    supabase.from("outdoor_play_reports").select("site_id, day, plays, source, verified").in("order_id", oids.length ? oids : none),
    supabase.rpc("org_display_names", { p_ids: [...orders.map((o) => o.vendor_org_id), c.buyer_org_id] }),
    supabase.from("outdoor_public_sites").select("id, lat, lng, address, type_key").in("id", orders.flatMap((o) => o.order_items.map((i) => i.selection.site_id)).concat(none)),
  ]);
  const name = new Map(((names ?? []) as { id: string; name: string }[]).map((n) => [n.id, n.name]));
  const site = new Map((sites ?? []).map((s) => [s.id, s]));
  const d = (x: string) => format.dateTime(new Date(`${x}T00:00:00Z`), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const rows = orders.flatMap((o) => o.order_items.map((i) => ({ ...i.selection, title: i.title, vendor: name.get(o.vendor_org_id) ?? "", order: o.number })));
  const pins = rows.map((r) => { const s = site.get(r.site_id); return s?.lat ? { id: r.site_id, lat: Number(s.lat), lng: Number(s.lng), label: r.code, title: r.title, state: "picked" as const } : null; }).filter((x) => x !== null);
  const photoCount = (photos ?? []).length;
  const covered = new Set((photos ?? []).map((p) => p.site_id)).size;
  return (
    <main id="main" className="mx-auto max-w-[900px] bg-paper px-6 py-8 print:max-w-none print:p-0" data-testid="pop-report">
      <style>{`@page { size: A4; margin: 14mm; } @media print { .pop-page { break-after: page; } .pop-site { break-inside: avoid; } }`}</style>
      <div className="mb-6 flex items-center justify-between gap-3 print:hidden">
        <Link href={`/outdoor/campaigns/${id}`} className="text-sm font-semibold text-ink-soft hover:text-ink">{t("back")}</Link>
        <PrintButton label={t("savePdf")} />
      </div>
      <header className="flex items-start justify-between gap-6 border-b-4 border-tunnel pb-5">
        <div>
          <p className="text-sm font-semibold text-ink-soft">{t("kicker")}</p>
          <h1 className="mt-1 text-3xl font-extrabold leading-tight">{c.name}</h1>
          <p className="mt-1 text-ink-soft">{name.get(c.buyer_org_id)} · {d(c.starts)} — {d(c.ends)}</p>
        </div>
        <Wordmark className="h-8 w-auto shrink-0 text-tunnel" />
      </header>
      <section className="mt-6 grid grid-cols-3 gap-3 text-center">
        {[[t("sites"), rows.length], [t("photos"), photoCount], [t("covered"), `${covered}/${rows.length}`]].map(([k, v]) => (
          <div key={String(k)} className="rounded-[14px] bg-cream p-4"><p className="text-3xl font-extrabold">{v}</p><p className="text-sm text-ink-soft">{k}</p></div>
        ))}
      </section>
      {pins.length > 0 && <div className="mt-6 print:hidden"><SitesMap pins={pins} className="h-64 rounded-[16px] ring-1 ring-line" /></div>}
      <section className="mt-8 grid gap-6">
        {rows.map((r) => {
          const ph = (photos ?? []).filter((p) => p.site_id === r.site_id);
          const pl = (plays ?? []).filter((p) => p.site_id === r.site_id);
          return (
            <article key={r.site_id + r.order} className="pop-site rounded-[18px] p-5 ring-1 ring-line" data-testid="pop-site">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-lg font-extrabold">{site.get(r.site_id)?.address ?? r.title} · {r.city}</h2>
                <p className="text-sm text-ink-soft">{r.code} · {r.vendor} · {r.order}</p>
              </div>
              <p className="text-sm">{d(r.starts)} — {d(r.ends)} ({t("days", { n: r.days })})</p>
              {ph.length === 0 ? <p className="mt-3 rounded-[12px] bg-mist p-3 text-sm text-ink-soft">{t("noPhotos")}</p> : (
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {ph.map((p) => (
                    <figure key={p.file_id}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`/api/files/${p.file_id}`} alt={t("photoAlt", { code: r.code })} className="aspect-[4/3] w-full rounded-[10px] object-cover ring-1 ring-line" />
                      <figcaption className="mt-1 text-xs text-ink-soft">{t(`kind_${p.kind}`)}{p.reviewed_at ? ` · ${t("approvedOn", { date: format.dateTime(new Date(p.reviewed_at), { dateStyle: "medium" }) })}` : ""}</figcaption>
                    </figure>
                  ))}
                </div>
              )}
              {pl.length > 0 && (
                <p className="mt-3 text-sm">{t("plays", { n: pl.reduce((a, p) => a + p.plays, 0), days: pl.length })} <span className="text-ink-soft">({pl.every((p) => p.verified) ? t("verified") : t("unverified")})</span></p>
              )}
            </article>
          );
        })}
      </section>
      <footer className="mt-10 border-t border-line pt-4 text-xs text-ink-soft">
        <p>{t("footer", { date: format.dateTime(new Date(), { dateStyle: "long" }), by: me.full_name ?? me.email })}</p>
        <p>{t("disclaimer")}</p>
      </footer>
    </main>
  );
}
