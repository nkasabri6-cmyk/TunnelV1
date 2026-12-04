import { cookies } from "next/headers";
import { getFormatter, getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { Link } from "@/i18n/navigation";
import { buttonClass } from "@/components/ui/button";
import { AREA_COOKIE, isRegion, regionAreas } from "@/lib/domain/regions";
import { orderAgain } from "@/lib/actions/home";
import { getMyWorkspaces, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { categoryArt, mediaUrl } from "@/lib/media";
import { dealOfferings } from "@/lib/data/deals";
import { shekel } from "@/lib/domain/pricing";
import { AreaPicker, OfferingCard, Rail, VendorCard, WorkCard, type OfferingCardData, type VendorCardData, type WorkCardData } from "./feed";

type Feed = { near: VendorCardData[]; nationwide: VendorCardData[]; top_rated: VendorCardData[]; new_vendors: VendorCardData[];
  popular: OfferingCardData[]; digital: OfferingCardData[]; work: WorkCardData[] };

/** Customer home: rails built only from real data (see home_feed in M18). Empty rails are not shown. */
export async function HomeFeed({ locale }: { locale: Locale }) {
  const area = (await cookies()).get(AREA_COOKIE)?.value;
  const region = isRegion(area) ? area : undefined;
  const supabase = await createClient();
  const user = await getUser();
  const [{ data }, favs, again] = await Promise.all([
    supabase.rpc("home_feed", { p_areas: region ? regionAreas(region) : [] }),
    user ? supabase.from("favorites").select("org_id").eq("user_id", user.id).order("created_at", { ascending: false }).limit(24) : Promise.resolve({ data: [] }),
    user ? recentOrders() : Promise.resolve([]),
  ]);
  const feed = (data ?? {}) as Feed;
  const favIds = ((favs.data ?? []) as { org_id: string }[]).map((f) => f.org_id);
  const { data: favCards } = favIds.length ? await supabase.rpc("vendor_cards", { p_ids: favIds }) : { data: [] };
  const fav = new Set(favIds);
  const back = user ? "/" : undefined;
  const t = await getTranslations("feed");
  const tr = (k: string) => t(`region_${k}`);
  const format = await getFormatter();
  const tp = await getTranslations("promo");
  const deals = await dealOfferings(12);
  const { data: dealCards } = deals.length ? await supabase.rpc("offering_cards", { p_ids: deals.map((d) => d.id) }) : { data: [] };
  const dealOf = new Map(deals.map((d) => [d.id, d.deal]));
  // bundles from stores (M30): one price for several products of the same business
  const { data: pkgRows, error: pkgErr } = await supabase.from("store_packages").select("id, org_id, title, price, items, cover_path").order("created_at", { ascending: false }).limit(12);
  const pkgs = pkgErr ? [] : ((pkgRows ?? []) as { id: string; org_id: string; title: string; price: number; items: unknown[]; cover_path: string | null }[]);
  const { data: pkgVendors } = pkgs.length ? await supabase.rpc("vendor_cards", { p_ids: [...new Set(pkgs.map((p) => p.org_id))] }) : { data: [] };
  const pv = new Map(((pkgVendors ?? []) as VendorCardData[]).map((v) => [v.id, v]));
  const tsr = await getTranslations("store");

  return (
    <div className="mt-12 sm:mt-16">
      <AreaPicker current={region} />
      {region && (
        <Rail id="near" title={t("near", { area: tr(region) })} count={feed.near?.length ?? 0}>
          {feed.near.map((v) => <VendorCard key={v.id} v={v} fav={fav.has(v.id)} back={back} />)}
        </Rail>
      )}
      {region && (feed.near?.length ?? 0) === 0 && <p className="mx-auto mt-6 max-w-[1240px] px-5 text-ink-soft sm:px-8">{t("nearEmpty")}</p>}
      <Rail id="favorites" title={t("favorites")} count={(favCards as VendorCardData[] | null)?.length ?? 0}>
        {((favCards ?? []) as VendorCardData[]).map((v) => <VendorCard key={v.id} v={v} fav back={back} />)}
      </Rail>
      <Rail id="again" title={t("again")} count={again.length}>
        {again.map((o) => (
          <li key={o.id} className="w-[15.5rem] shrink-0 snap-start sm:w-[17rem]">
            <form action={orderAgain} className="grid h-full grid-cols-[4rem_minmax(0,1fr)] content-between gap-x-3 gap-y-4 rounded-[18px] p-4 ring-1 ring-line">
              <input type="hidden" name="order" value={o.id} />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={o.cover ?? categoryArt("print")} alt="" className="size-16 rounded-[12px] bg-cream object-cover" />
              <span className="min-w-0">
                <span className="line-clamp-2 font-bold leading-snug">{o.items}</span>
                <span className="mt-1 block truncate text-sm text-ink-soft">{o.vendor} · {format.dateTime(new Date(o.created_at), { dateStyle: "medium" })}</span>
              </span>
              <button className={buttonClass("quiet", "sm", "col-span-2 justify-self-start")}>{t("againCta")}</button>
            </form>
          </li>
        ))}
      </Rail>
      <Rail id="deals" title={tp("dealsRail")} count={(dealCards as OfferingCardData[] | null)?.length ?? 0}>
        {((dealCards ?? []) as OfferingCardData[]).map((o) => {
          const d = dealOf.get(o.id)!;
          return <OfferingCard key={o.id} o={o} locale={locale} badge={d.kind === "percent" ? tp("off", { n: d.value }) : tp("offAmount", { amount: shekel(d.value, locale) })} />;
        })}
      </Rail>
      <Rail id="packages" title={tsr("sec_packages")} count={pkgs.filter((p) => pv.has(p.org_id)).length}>
        {pkgs.filter((p) => pv.has(p.org_id)).map((p) => {
          const v = pv.get(p.org_id)!;
          return (
            <li key={p.id} className="w-[15.5rem] shrink-0 snap-start sm:w-[17rem]">
              <Link href={`/v/${v.slug}#packages`} className="group block">
                <span className="relative block overflow-hidden rounded-[16px] bg-cream">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={mediaUrl(p.cover_path) ?? categoryArt("print")} alt="" loading="lazy" className="aspect-[4/3] w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]" />
                  <span className="absolute start-2 top-2 rounded-full bg-tunnel px-2.5 py-0.5 text-xs font-bold text-paper">{tsr("pubPackage")} · {p.items.length}</span>
                </span>
                <span className="mt-2 block font-bold leading-snug">{p.title}</span>
                <span className="block truncate text-sm text-ink-soft">{v.name}</span>
                <span className="text-sm font-bold" dir="ltr">{shekel(p.price, locale)} <span className="font-normal text-ink-soft">{tsr("plusVat")}</span></span>
              </Link>
            </li>
          );
        })}
      </Rail>
      <Rail id="top" title={t("topRated")} note={t("topRatedNote")} count={feed.top_rated?.length ?? 0}>
        {feed.top_rated?.map((v) => <VendorCard key={v.id} v={v} fav={fav.has(v.id)} back={back} />)}
      </Rail>
      <Rail id="popular" title={t("popular")} note={t("popularNote")} count={feed.popular?.length ?? 0}>
        {feed.popular?.map((o) => <OfferingCard key={o.id} o={o} locale={locale} />)}
      </Rail>
      <Rail id="digital" title={t("digital")} count={feed.digital?.length ?? 0}>
        {feed.digital?.map((o) => <OfferingCard key={o.id} o={o} locale={locale} />)}
      </Rail>
      <Rail id="work" title={t("work")} count={feed.work?.length ?? 0}>
        {feed.work?.map((w) => <WorkCard key={w.id} w={w} />)}
      </Rail>
      {!region && (
        <Rail id="nation" title={t("nationwide")} count={feed.nationwide?.length ?? 0}>
          {feed.nationwide?.map((v) => <VendorCard key={v.id} v={v} fav={fav.has(v.id)} back={back} />)}
        </Rail>
      )}
      <Rail id="new" title={t("newVendors")} count={feed.new_vendors?.length ?? 0}>
        {feed.new_vendors?.map((v) => <VendorCard key={v.id} v={v} fav={fav.has(v.id)} back={back} />)}
      </Rail>
    </div>
  );
}

/** The signed-in user's recent completed/delivered purchases (any of their workspaces). */
async function recentOrders() {
  const ws = await getMyWorkspaces();
  if (ws.length === 0) return [];
  const supabase = await createClient();
  const { data } = await supabase.from("orders").select("id,created_at,vendor_org_id,order_items(title,offering_id,offerings(cover_path))")
    .in("buyer_org_id", ws.map((w) => w.id)).in("status", ["completed", "delivered"]).order("created_at", { ascending: false }).limit(8);
  const rows = ((data ?? []) as unknown as { id: string; created_at: string; vendor_org_id: string; order_items: { title: string; offering_id: string | null; offerings: { cover_path: string | null } | null }[] }[])
    .filter((o) => o.order_items.some((i) => i.offering_id));
  const { data: names } = rows.length ? await supabase.rpc("org_display_names", { p_ids: [...new Set(rows.map((r) => r.vendor_org_id))] }) : { data: [] };
  const name = new Map(((names ?? []) as { id: string; name: string }[]).map((n) => [n.id, n.name]));
  return rows.map((o) => ({ id: o.id, created_at: o.created_at, vendor: name.get(o.vendor_org_id) ?? "—", items: o.order_items.map((i) => i.title).join(" · "), cover: mediaUrl(o.order_items[0]?.offerings?.cover_path) }));
}
