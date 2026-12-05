import { Fragment } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { ShareButton } from "@/components/store/share-button";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";
import { ProductGrid } from "@/components/store/product-grid";
import { mediaUrl } from "@/lib/media";
import { IconChat, IconPin, IconStar } from "@/components/ui/icons";
import { listings, vendor, type Listing } from "@/lib/data/store";
import { variants } from "@/lib/domain/search-words";
import { ContactForm } from "@/components/social/forms";
import { FavoriteButton } from "@/components/feed/feed";
import { Stars } from "@/components/social/stars";
import { buttonClass } from "@/components/ui/button";
import { getMyWorkspaces, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { portfolioUrl, type PortfolioItem } from "@/lib/data/portfolio";
import { ViewCounter } from "@/components/store/manager";
import { PackageRequest } from "@/components/store/package-request";
import { PackageBuy } from "@/components/store/package-buy";
import type { BriefField } from "@/components/orders/brief-form";
import { hasCreativeNetwork, hasStoreComplete, hasStoreManager, hasTrust } from "@/lib/data/features";
import { ReportButton } from "@/components/trust/report-button";
import { FollowButton } from "@/components/network/buttons";
import { storeFont } from "@/lib/fonts";
import { shekel } from "@/lib/domain/pricing";
import { videoEmbed } from "@/lib/domain/video";

type Review = { id: string; rating: number; body: string | null; vendor_reply: string | null; created_at: string; photos?: string[] };
type StorePage = { gallery?: string[]; videos?: { url: string; title: string }[]; phone?: string | null; whatsapp?: string | null; city?: string | null; address?: string | null;
  hours?: Record<string, string>; font?: string | null; availability?: "open" | "busy" | "away"; away_until?: string | null; policies?: Record<string, string>; featured?: string[]; sections?: string[]; accent?: string | null; cover_path?: string | null; logo_path?: string | null };
type Pkg = { id: string; title: string; description: string | null; price: number; items: { offering_id: string; qty: number }[]; cover_path: string | null };
const POLICIES = ["cancellation", "changes", "delivery", "files", "returns"] as const;
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
const ALL_SECTIONS = ["featured", "collections", "products", "packages", "gallery", "videos", "portfolio", "reviews", "about"];

type P = { params: Promise<{ locale: Locale; vendor: string }>; searchParams?: Promise<{ sq?: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const v = await vendor((await params).vendor);
  return v ? { title: v.name, description: v.page?.tagline ?? undefined } : {};
}

export default async function VendorPage({ params, searchParams }: P) {
  const { locale, vendor: slug } = await params;
  const sq = String((await searchParams)?.sq ?? "").slice(0, 80).trim();
  setRequestLocale(locale);
  const v = await vendor(slug);
  if (!v) notFound();
  const allItems = await listings({ vendor: v.id });
  // X4.13: search inside this store (every word must match the title, summary or a translation)
  const items = sq ? allItems.filter((i) => storeMatch(i, sq)) : allItems;
  const t = await getTranslations("store");
  const tb = await getTranslations("businessTypes");
  const ts = await getTranslations("social");
  const format = await getFormatter();
  const supabase = await createClient();
  const tp = await getTranslations("portfolio");
  const [{ data: rating }, { data: rv }, user, { data: pf }] = await Promise.all([
    supabase.rpc("vendor_rating", { p_org: v.id }),
    supabase.from("reviews").select("*").eq("vendor_org_id", v.id).eq("hidden", false).order("created_at", { ascending: false }).limit(20),
    getUser(),
    supabase.from("portfolio_items").select("*").eq("org_id", v.id).eq("published", true).order("sort").order("created_at", { ascending: false }).limit(24),
  ]);
  const work = (pf ?? []) as PortfolioItem[];
  const { data: favRow } = user ? await supabase.from("favorites").select("org_id").eq("user_id", user.id).eq("org_id", v.id).maybeSingle() : { data: null };
  const score = ((rating ?? []) as { avg: number | null; count: number }[])[0];
  const reviews = (rv ?? []) as Review[];
  const allMine = user ? await getMyWorkspaces() : [];
  const canReport = !!user && (await hasTrust());
  const trust = canReport && !allMine.some((w) => w.id === v.id);
  const mine = allMine.filter((w) => w.id !== v.id).map((w) => ({ id: w.id, name: w.name }));
  const network = (await hasCreativeNetwork()) ? ((await supabase.rpc("org_social_counts", { p_org: v.id })).data as { followers: number; works: number; appreciations: number; following: boolean } | null) : null;
  const tn = await getTranslations("network");
  const ta = await getTranslations("app");
  const cover = mediaUrl((v.page as { cover_path?: string | null } | null)?.cover_path);
  const logo = mediaUrl((v.page as { logo_path?: string | null } | null)?.logo_path);
  const types = v.business_types.filter((b) => b !== "customer").map((b) => tb(b)).join(" · ");
  const sp = (v.page ?? {}) as StorePage;
  const pro = await hasStoreManager();
  const [{ data: colRows }, { data: pkgRows }] = pro ? await Promise.all([
    supabase.from("store_collections").select("id, name, translations, store_collection_items(offering_id, sort)").eq("org_id", v.id).order("sort"),
    supabase.from("store_packages").select("id, title, description, price, items, cover_path").eq("org_id", v.id).order("sort"),
  ]) : [{ data: [] }, { data: [] }];
  const byId = new Map(items.map((i) => [i.id, i]));
  const featured = (sp.featured ?? []).map((id) => byId.get(id)).filter((x): x is (typeof items)[number] => !!x);
  const collections = ((colRows ?? []) as { id: string; name: string; translations: Record<string, string>; store_collection_items: { offering_id: string; sort: number }[] }[])
    .map((c) => ({ id: c.id, name: c.translations?.[locale] || c.name, items: [...c.store_collection_items].sort((a, b) => a.sort - b.sort).map((x) => byId.get(x.offering_id)).filter((x): x is (typeof items)[number] => !!x) }))
    .filter((c) => c.items.length);
  const pkgs = (pkgRows ?? []) as Pkg[];
  // bundles bought straight to the cart (M33): shared questions and the real saving against the items' own prices
  const complete = pro && pkgs.length > 0 && (await hasStoreComplete());
  const pkgExtra = new Map<string, { fields: BriefField[]; separate: number | null }>();
  if (complete) await Promise.all(pkgs.map(async (p) => {
    const [{ data: f }, prices] = await Promise.all([
      supabase.rpc("package_brief_fields", { p_package: p.id }),
      Promise.all(p.items.map(async (i) => {
        const { data: sel } = await supabase.rpc("package_selection", { p_offering: i.offering_id, p_qty: i.qty });
        const { data: r } = await supabase.rpc("price_offering", { p_offering: i.offering_id, p_sel: sel });
        return (r as { ok?: boolean; total?: number } | null)?.ok ? Number((r as { total: number }).total) : null;
      })),
    ]);
    pkgExtra.set(p.id, { fields: (f ?? []) as BriefField[], separate: prices.every((x) => x != null) ? prices.reduce((a: number, x) => a + (x as number), 0) : null });
  }));
  const gallery = sp.gallery ?? [];
  const videos = (sp.videos ?? []).map((x) => ({ ...x, embed: videoEmbed(x.url) })).filter((x) => x.embed);
  const order = (sp.sections?.length ? sp.sections : ALL_SECTIONS).filter((k) => ALL_SECTIONS.includes(k));
  const has: Record<string, boolean> = { featured: featured.length > 0, collections: collections.length > 0, products: true, packages: pkgs.length > 0,
    gallery: gallery.length > 0, videos: videos.length > 0, portfolio: work.length > 0, reviews: true, about: true };
  const shown = order.filter((k) => has[k]);
  const label = (k: string) => k === "products" ? ta("products") : k === "reviews" ? ta("reviews") : k === "about" ? ta("about") : k === "portfolio" ? ta("work") : t(`sec_${k}`);
  const sections = shown.filter((k) => k !== "featured").map((k) => [k, label(k)] as const);
  const hours = sp.hours ?? {};
  const accent = sp.accent ?? undefined;
  const font = storeFont(sp.font);
  const wa = sp.whatsapp ? `https://wa.me/${sp.whatsapp.replace(/\D/g, "")}` : null;

  return (
    <>
      <SiteHeader />
      {font && <link rel="stylesheet" href={`/fonts/${font.slug}/font.css`} precedence="default" />}
      <main id="main" className="pb-24" style={font ? { fontFamily: `"${font.family}", var(--font-sans)` } : undefined} data-store-font={font?.slug}>
        {/* Store header: cover, logo, name, rating, areas */}
        <header className="mx-auto max-w-[1240px] sm:px-8 sm:pt-6">
          <div className="relative">
            {cover
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={cover} alt="" className="aspect-[2/1] w-full object-cover sm:aspect-[3/1] sm:rounded-[28px] lg:aspect-[7/2]" />
              : <div className="aspect-[3/1] w-full bg-cream sm:rounded-[28px]" />}
            <div className="absolute end-3 top-3"><FavoriteButton org={v.id} on={!!favRow} back={`/v/${v.slug}`} /></div>
          </div>
          <div className="relative px-5 sm:px-2">
            {logo && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logo} alt="" className="-mt-10 size-20 rounded-[22px] shadow-[var(--shadow-card)] ring-4 ring-paper sm:-mt-12 sm:size-24" />
            )}
            <h1 className={`text-[clamp(1.9rem,5vw,2.8rem)] font-extrabold leading-tight tracking-[-0.01em] ${logo ? "mt-3" : "mt-6"}`}>{v.name}</h1>
            {accent && <span aria-hidden className="mt-2 block h-1 w-14 rounded-full" style={{ background: accent }} />}
            {v.page?.tagline && <p className="mt-1.5 text-lg text-ink-soft">{v.page.tagline}</p>}
            <ul className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.95rem]">
              {score && Number(score.count) > 0 && (
                <li><a href="#reviews" className="inline-flex items-center gap-1 font-semibold underline-offset-4 hover:underline"><IconStar className="size-4" />{Number(score.avg).toFixed(1)}
                  <span className="font-normal text-ink-soft">({ts("reviewsCount", { count: Number(score.count) })})</span></a></li>
              )}
              {sp.availability && sp.availability !== "open" && (
                <li data-testid="store-availability" className={`rounded-full px-2.5 py-0.5 text-sm font-semibold ${sp.availability === "away" ? "bg-wine-tint text-wine" : "bg-accent text-on-accent"}`}>
                  {t(`av_${sp.availability}`)}{sp.availability === "away" && sp.away_until ? ` · ${t("awayUntilShort", { date: format.dateTime(new Date(sp.away_until), { dateStyle: "medium" }) })}` : ""}</li>
              )}
              <li className="text-ink-soft">{types}</li>
              {((v.page?.service_areas?.length ?? 0) > 0 || sp.city) && <li className="inline-flex items-center gap-1 text-ink-soft"><IconPin className="size-4" />{[sp.city, ...(v.page?.service_areas ?? [])].filter(Boolean).join(" · ")}</li>}
            </ul>
            <div className="mt-4 flex flex-wrap gap-2">
              <a href="#contact" className="inline-flex h-9 items-center gap-1.5 rounded-full bg-paper px-3.5 text-sm font-semibold ring-1 ring-line hover:ring-ink"><IconChat className="size-4" />{ta("message")}</a>
              {sp.phone && <a href={`tel:${sp.phone.replace(/[^+\d]/g, "")}`} className="inline-flex h-9 items-center rounded-full bg-paper px-3.5 text-sm font-semibold ring-1 ring-line hover:ring-ink" dir="ltr">{sp.phone}</a>}
              {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center rounded-full px-3.5 text-sm font-semibold text-paper" style={{ background: "#1f8f4e" }}>{t("pubWhatsapp")}</a>}
              <ShareButton title={v.name} />
              {network && !allMine.some((w) => w.id === v.id) && <FollowButton org={v.id} following={network.following} signedIn={!!user} loginHref={`/login?next=${encodeURIComponent(`/v/${v.slug}`)}`} />}
              {trust && <div className="self-center" data-testid="report-business"><ReportButton kind="business" target={v.id} /></div>}
              {network && <span className="self-center text-sm text-ink-soft" data-testid="store-followers">{tn("followers", { n: network.followers })} · {tn("likes", { n: network.appreciations })}</span>}
            </div>
          </div>
          <nav aria-label={v.name} className="sticky top-[calc(4rem+env(safe-area-inset-top))] z-30 mt-5 border-b border-line bg-paper/95 px-5 backdrop-blur sm:top-[72px] sm:px-2">
            <ul className="flex gap-1 overflow-x-auto">
              {sections.map(([id, label]) => <li key={id}><a href={`#${id}`} className="inline-flex h-12 items-center whitespace-nowrap border-b-[3px] border-transparent px-3 font-semibold text-ink-soft hover:border-ink hover:text-ink">{label}</a></li>)}
            </ul>
          </nav>
        </header>

        <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
          {shown.map((k) => {
            if (k === "featured") return (
              <section key={k} aria-labelledby="featured-h" className="pt-8" data-testid="store-featured">
                <h2 id="featured-h" className="mb-5 text-[1.35rem] font-bold sm:text-2xl">{t("sec_featured")}</h2>
                <ProductGrid items={featured} locale={locale} showVendor={false} />
              </section>);
            if (k === "collections") return (
              <section key={k} id="collections" aria-labelledby="collections-h" className="scroll-mt-36 pt-10" data-testid="store-collections">
                <h2 id="collections-h" className="sr-only">{t("sec_collections")}</h2>
                {collections.map((c) => (
                  <div key={c.id} className="mb-8"><h3 className="mb-4 text-xl font-bold">{c.name}</h3><ProductGrid items={c.items} locale={locale} showVendor={false} /></div>
                ))}
              </section>);
            if (k === "products") return (
              <section key={k} id="products" aria-labelledby="products-h" className="scroll-mt-36 pt-8">
                <h2 id="products-h" className="mb-5 text-[1.35rem] font-bold sm:text-2xl">{collections.length ? t("allProducts") : ta("products")}</h2>
                {allItems.length > 3 && (
                  <form action="#products" method="get" role="search" className="mb-5 flex max-w-md gap-2" data-testid="store-search">
                    <label htmlFor="sq" className="sr-only">{t("searchStore")}</label>
                    <input id="sq" name="sq" type="search" defaultValue={sq} placeholder={t("searchStore")} className="h-11 w-0 min-w-0 flex-1 rounded-full border border-line bg-paper px-4" />
                    <button className="h-11 shrink-0 rounded-full bg-ink px-5 font-semibold text-paper">{t("searchGo")}</button>
                  </form>
                )}
                {sq && <p className="mb-4 text-ink-soft" role="status" data-testid="store-search-result">{t("searchResults", { n: items.length, q: sq })} <Link href={`/v/${slug}#products`} className="font-semibold text-tunnel underline-offset-4 hover:underline">{t("searchClear")}</Link></p>}
                {items.length ? <ProductGrid items={items} locale={locale} showVendor={false} /> : <p className="text-ink-soft">{sq ? t("searchNone") : t("noOfferings")}</p>}
              </section>);
            if (k === "packages") return (
              <section key={k} id="packages" aria-labelledby="packages-h" className="scroll-mt-36 pt-12" data-testid="store-packages">
                <h2 id="packages-h" className="mb-5 text-[1.35rem] font-bold sm:text-2xl">{t("sec_packages")}</h2>
                <ul className="grid gap-4 md:grid-cols-2">
                  {pkgs.map((p) => (
                    <li key={p.id} className="grid gap-3 rounded-[22px] bg-paper p-5 ring-1 ring-line">
                      <div className="flex items-start gap-4">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {p.cover_path && <img src={mediaUrl(p.cover_path)!} alt="" className="size-20 shrink-0 rounded-[14px] bg-cream object-cover" />}
                        <div className="min-w-0">
                          <span className="rounded-full bg-wine-tint px-2.5 py-0.5 text-xs font-bold text-wine">{t("pubPackage")}</span>
                          <h3 className="mt-1.5 text-lg font-bold">{p.title}</h3>
                          {p.description && <p className="mt-1 text-sm text-ink-soft">{p.description}</p>}
                        </div>
                      </div>
                      <ul className="text-sm">{p.items.map((i) => <li key={i.offering_id}>• {byId.get(i.offering_id)?.title ?? "—"} × {i.qty}</li>)}</ul>
                      <p className="text-2xl font-extrabold"><span dir="ltr">{shekel(p.price, locale)}</span> <span className="text-sm font-normal text-ink-soft">{t("plusVat")}</span></p>
                      {(() => {
                        const x = pkgExtra.get(p.id);
                        const login = `/login?next=${encodeURIComponent(`/v/${v.slug}#packages`)}`;
                        const request = <PackageRequest pkg={p.id} workspaces={mine} loginHref={login} signedIn={!!user} />;
                        if (!x || x.separate == null) return request;
                        return (
                          <>
                            {x.separate > p.price && <p className="text-sm font-semibold text-ok" data-testid="pkg-saving">{t("pkgSave", { amount: shekel(x.separate - p.price, locale) })}</p>}
                            <PackageBuy pkg={p.id} fields={x.fields} signedIn={!!user} loginHref={login} />
                            <details className="text-sm"><summary className="cursor-pointer text-ink-soft">{t("pkgOr")} {t("requestPackage")}</summary><div className="mt-2">{request}</div></details>
                          </>
                        );
                      })()}
                    </li>
                  ))}
                </ul>
              </section>);
            if (k === "gallery") return (
              <section key={k} id="gallery" aria-labelledby="gallery-h" className="scroll-mt-36 pt-12">
                <h2 id="gallery-h" className="mb-5 text-[1.35rem] font-bold sm:text-2xl">{t("sec_gallery")}</h2>
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {gallery.map((g, i) => <li key={g}><img src={mediaUrl(g)!} alt={`${v.name} — ${i + 1}`} loading="lazy" className="aspect-[4/3] w-full rounded-[16px] bg-cream object-cover" /></li>)}
                </ul>
              </section>);
            if (k === "videos") return (
              <section key={k} id="videos" aria-labelledby="videos-h" className="scroll-mt-36 pt-12">
                <h2 id="videos-h" className="mb-5 text-[1.35rem] font-bold sm:text-2xl">{t("sec_videos")}</h2>
                <ul className="grid gap-4 md:grid-cols-2">
                  {videos.map((x) => (
                    <li key={x.url}><iframe src={x.embed!} title={x.title || v.name} loading="lazy" allow="encrypted-media; picture-in-picture; fullscreen" referrerPolicy="strict-origin-when-cross-origin"
                      className="aspect-video w-full rounded-[18px] bg-ink" />{x.title && <p className="mt-2 font-semibold">{x.title}</p>}</li>
                  ))}
                </ul>
              </section>);
            if (k === "portfolio") return (
            <section key={k} id="portfolio" aria-labelledby="work" className="scroll-mt-36 pt-14">
              <h2 className="text-[1.35rem] font-bold sm:text-2xl">{tp("title")}</h2>
              <ul className="mt-5 grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-3">
                {work.map((w) => (
                  <li key={w.id}>
                    <figure>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={portfolioUrl(w.images[0])} alt={w.title} loading="lazy" className="aspect-[4/3] w-full rounded-[18px] object-cover" />
                      <figcaption className="mt-2 px-0.5">
                        <span className="block font-bold leading-snug">{w.title}</span>
                        {(w.client_name || w.year) && <span className="text-sm text-ink-soft">{[w.client_name, w.year].filter(Boolean).join(" · ")}</span>}
                      </figcaption>
                    </figure>
                  </li>
                ))}
              </ul>
            </section>);
            return null;
          })}

          {shown.includes("reviews") && <section id="reviews" aria-labelledby="reviews-h" className="scroll-mt-36 pt-14">
            <h2 id="reviews-h" className="text-[1.35rem] font-bold sm:text-2xl">{ts("reviews")}</h2>
            {reviews.length === 0 ? <p className="mt-3 text-ink-soft">{ts("noReviews")}</p> : (
              <ul className="mt-5 grid gap-4 md:grid-cols-2">
                {reviews.map((r) => (
                  <li key={r.id} className="border-t border-line pt-4">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <Stars value={r.rating} label={ts("stars", { n: r.rating })} size="text-lg" />
                      <span className="text-sm text-ink-soft">{format.dateTime(new Date(r.created_at), { dateStyle: "medium" })} · {ts("verified")}</span>
                    </div>
                    {r.body && <p className="mt-2 whitespace-pre-line">{r.body}</p>}
                    {(r.photos ?? []).length > 0 && (
                      <ul className="mt-3 flex flex-wrap gap-2" data-testid="review-photo-list">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {(r.photos ?? []).map((ph) => <li key={ph}><img src={mediaUrl(ph)!} alt="" loading="lazy" className="size-24 rounded-[12px] object-cover ring-1 ring-line" /></li>)}
                      </ul>
                    )}
                    {r.vendor_reply && <p className="mt-3 border-s-[3px] border-wine ps-3 text-[0.95rem]"><span className="font-semibold">{ts("vendorReply")}:</span> {r.vendor_reply}</p>}
                    {canReport && <div className="mt-2"><ReportButton kind="review" target={r.id} /></div>}
                  </li>
                ))}
              </ul>
            )}
          </section>}

          <div className="grid gap-10 pt-14 lg:grid-cols-[1fr_26rem]">
            <section id="about" aria-labelledby="about-h" className="scroll-mt-36">
              <h2 id="about-h" className="text-[1.35rem] font-bold sm:text-2xl">{ta("about")}</h2>
              {v.page?.about && <p className="mt-3 max-w-[62ch] whitespace-pre-line text-ink-soft">{v.page.about}</p>}
              {v.page?.website && (<a href={v.page.website} rel="noopener noreferrer nofollow" target="_blank" className="mt-3 inline-block font-semibold text-tunnel underline underline-offset-4" dir="ltr">{v.page.website.replace(/^https?:\/\//, "")}</a>)}
              <p className="mt-4 text-sm text-ink-soft">{v.vat_exempt ? t("exemptNote") : t("vatNote")}</p>
              {sp.policies && Object.values(sp.policies).some(Boolean) && (
                <section className="mt-6" data-testid="store-policies">
                  <h3 className="font-bold">{t("policies")}</h3>
                  <dl className="mt-2 grid gap-3 text-sm">
                    {POLICIES.filter((k) => sp.policies?.[k]).map((k) => <div key={k}><dt className="font-semibold">{t(`pol_${k}`)}</dt><dd className="mt-0.5 whitespace-pre-line text-ink-soft">{sp.policies![k]}</dd></div>)}
                  </dl>
                </section>
              )}
              {(sp.address || Object.keys(hours).length > 0) && (
                <div className="mt-6 grid gap-4 sm:grid-cols-2">
                  {sp.address && <p className="flex items-start gap-2"><IconPin className="mt-0.5 size-4 shrink-0" />{sp.address}</p>}
                  {Object.keys(hours).length > 0 && (
                    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm" data-testid="store-hours">
                      <dt className="col-span-2 mb-1 font-bold">{t("pubHours")}</dt>
                      {DAYS.map((d) => <Fragment key={d}><dt className="text-ink-soft">{t(`d_${d}`)}</dt><dd dir="ltr" className="text-end">{hours[d] ?? t("closed")}</dd></Fragment>)}
                    </dl>
                  )}
                </div>
              )}
            </section>
            <section id="contact" aria-labelledby="contact-h" className="scroll-mt-36 rounded-[20px] p-5 ring-1 ring-line sm:p-6">
              <h2 id="contact-h" className="text-lg font-bold">{ts("contactTitle", { name: v.name })}</h2>
              <div className="mt-3">
                {!user ? <Link href={`/login?next=${encodeURIComponent(`/v/${v.slug}`)}`} className={buttonClass("primary")}>{ts("contactLogin")}</Link>
                  : mine.length === 0 ? <p className="text-ink-soft">{ts("contactNoWorkspace")} <Link href="/app/new" className="font-semibold text-tunnel underline">{ts("createWorkspace")}</Link></p>
                  : <ContactForm to={v.id} name={v.name} workspaces={mine} />}
              </div>
            </section>
          </div>
        </div>
      </main>
      {pro && <ViewCounter org={v.id} />}
      <SiteFooter />
    </>
  );
}

const fold = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0591-\u05C7\u064B-\u065F]/g, "");
function storeMatch(i: Listing, q: string) {
  const hay = fold([i.title, i.summary ?? "", ...Object.values(i.translations ?? {}).flatMap((x) => [x.title ?? "", x.summary ?? ""])].join(" "));
  return fold(q).split(/\s+/).filter((w) => w.length > 1).every((w) => variants(w).some((v) => hay.includes(v)));
}
