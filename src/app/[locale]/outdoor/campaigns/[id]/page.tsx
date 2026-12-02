import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { Notice } from "@/components/ui/notice";
import { PrintButton } from "@/components/outdoor/print-button";
import { SitesMap } from "@/components/outdoor/static-map";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { shekel } from "@/lib/domain/pricing";
import { portfolioUrl } from "@/lib/data/portfolio";

type Item = { id: string; title: string; price: number; selection: { site_id: string; code: string; city: string; starts: string; ends: string; days: number; print: boolean; install: boolean } };
type Order = { id: string; number: string; status: string; subtotal: number; vat: number; total: number; vendor_org_id: string; order_items: Item[] };

/** One campaign across companies: what each company answered, dates, prices, proof photos and a printable proposal. */
export default async function CampaignDetail({ params, searchParams }: { params: Promise<{ locale: Locale; id: string }>; searchParams: Promise<{ new?: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  await requireProfile(locale, `/outdoor/campaigns/${id}`);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const t = await getTranslations("outdoor");
  const to = await getTranslations("orders");
  const format = await getFormatter();
  const supabase = await createClient();
  const { data: c } = await supabase.from("outdoor_campaigns").select("id, name, budget, note, starts, ends, created_at").eq("id", id).maybeSingle();
  if (!c) notFound();
  const { data: ords } = await supabase.from("orders").select("id, number, status, subtotal, vat, total, vendor_org_id, order_items(id, title, price, selection)").eq("campaign_id", id).order("created_at");
  const orders = (ords ?? []) as unknown as Order[];
  const siteIds = orders.flatMap((o) => o.order_items.map((i) => i.selection.site_id));
  const [{ data: sites }, { data: proofs }, { data: names }] = await Promise.all([
    supabase.from("outdoor_public_sites").select("id, lat, lng, images, address").in("id", siteIds.length ? siteIds : ["00000000-0000-0000-0000-000000000000"]),
    supabase.from("file_assets").select("entity_id").eq("entity_type", "order").eq("purpose", "evidence").is("deleted_at", null).in("entity_id", orders.length ? orders.map((o) => o.id) : ["00000000-0000-0000-0000-000000000000"]),
    supabase.rpc("org_display_names", { p_ids: orders.map((o) => o.vendor_org_id) }),
  ]);
  const vendorName = new Map(((names ?? []) as { id: string; name: string }[]).map((n) => [n.id, n.name]));
  const siteMap = new Map((sites ?? []).map((s) => [s.id, s]));
  const proofCount = (oid: string) => (proofs ?? []).filter((p) => p.entity_id === oid).length;
  const live = orders.filter((o) => !["declined", "cancelled"].includes(o.status));
  const sum = (k: "subtotal" | "vat" | "total") => live.reduce((a, o) => a + o[k], 0);
  const d = (s: string) => format.dateTime(new Date(`${s}T00:00:00Z`), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const pins = orders.flatMap((o) => o.order_items.map((i) => { const s = siteMap.get(i.selection.site_id); return s?.lat ? { id: i.selection.site_id, lat: Number(s.lat), lng: Number(s.lng), label: i.selection.code, title: i.title, state: ["declined", "cancelled"].includes(o.status) ? "busy" as const : "picked" as const } : null; })).filter((x) => x !== null);
  const tone = (s: string) => ["declined", "cancelled"].includes(s) ? "text-wine" : s === "pending_vendor" ? "text-ink-soft" : "text-ok";
  return (
    <>
      <div className="print:hidden"><SiteHeader /></div>
      <main id="main" className="mx-auto max-w-[1100px] px-4 pb-24 pt-8 sm:px-8 print:max-w-none print:p-0">
        {(await searchParams).new && <div className="mb-5 print:hidden"><Notice tone="ok">{t("sentNotice", { n: orders.length })}</Notice></div>}
        <Link href="/outdoor/campaigns" className="text-sm font-semibold text-ink-soft hover:text-ink print:hidden">{t("myCampaigns")}</Link>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-[clamp(1.8rem,5vw,2.6rem)] font-extrabold leading-tight tracking-[-0.01em]">{c.name}</h1>
            <p className="text-ink-soft">{d(c.starts)} — {d(c.ends)} · {t("sitesN", { n: siteIds.length })} · {t("companiesN", { n: orders.length })}</p>
          </div>
          <PrintButton label={t("printProposal")} />
        </div>
        {pins.length > 0 && <SitesMap pins={pins} className="mt-6 h-72 rounded-[20px] ring-1 ring-line print:h-64" />}
        <div className="mt-8 grid gap-5">
          {orders.map((o) => (
            <section key={o.id} className="break-inside-avoid rounded-[20px] ring-1 ring-line" data-testid="campaign-order">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
                <p className="font-bold">{vendorName.get(o.vendor_org_id)} <span className="ms-1 text-sm font-normal text-ink-soft">{o.number}</span></p>
                <p className={`text-sm font-bold ${tone(o.status)}`}>{to(`status_${o.status}`)}</p>
              </div>
              <ul className="divide-y divide-line">
                {o.order_items.map((i) => {
                  const s = siteMap.get(i.selection.site_id);
                  return (
                    <li key={i.id} className="flex gap-4 p-4">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={s?.images?.[0] ? portfolioUrl(s.images[0]) : "/outdoor/billboard.svg"} alt="" className="size-16 shrink-0 rounded-[10px] object-cover" />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold">{s?.address ?? i.title}</p>
                        <p className="text-sm text-ink-soft">{i.selection.city} · {i.selection.code} · {d(i.selection.starts)} — {d(i.selection.ends)} ({t("daysN", { n: i.selection.days })})
                          {i.selection.print ? ` · ${t("print")}` : ""}{i.selection.install ? ` · ${t("install")}` : ""}</p>
                      </div>
                      <p className="shrink-0 font-semibold">{shekel(i.price, locale)}</p>
                    </li>
                  );
                })}
              </ul>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3 text-sm">
                <span>{t("orderTotal", { price: shekel(o.total, locale) })}</span>
                <span className="flex items-center gap-4 print:hidden">
                  <span className={proofCount(o.id) ? "font-semibold text-ok" : "text-ink-soft"}>{proofCount(o.id) ? t("proofReady", { n: proofCount(o.id) }) : t("proofWaiting")}</span>
                  <Link href={`/orders/${o.id}`} className="font-semibold text-tunnel underline-offset-4 hover:underline">{t("openOrder")}</Link>
                </span>
              </div>
            </section>
          ))}
        </div>
        <div className="mt-6 grid gap-1 rounded-[20px] bg-cream p-5 sm:ms-auto sm:max-w-sm">
          <div className="flex justify-between"><span>{t("beforeVat")}</span><span>{shekel(sum("subtotal"), locale)}</span></div>
          <div className="flex justify-between text-ink-soft"><span>{t("vat")}</span><span>{shekel(sum("vat"), locale)}</span></div>
          <div className="flex justify-between border-t border-line pt-2 text-lg font-extrabold"><span>{t("total")}</span><span>{shekel(sum("total"), locale)}</span></div>
          {c.budget ? <p className="text-sm text-ink-soft">{t("budgetIs", { price: shekel(c.budget, locale) })}</p> : null}
        </div>
      </main>
    </>
  );
}
