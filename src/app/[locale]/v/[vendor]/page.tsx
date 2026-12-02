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
import { listings, vendor } from "@/lib/data/store";
import { ContactForm } from "@/components/social/forms";
import { FavoriteButton } from "@/components/feed/feed";
import { Stars } from "@/components/social/stars";
import { buttonClass } from "@/components/ui/button";
import { getMyWorkspaces, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { portfolioUrl, type PortfolioItem } from "@/lib/data/portfolio";

type Review = { id: string; rating: number; body: string | null; vendor_reply: string | null; created_at: string };

type P = { params: Promise<{ locale: Locale; vendor: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const v = await vendor((await params).vendor);
  return v ? { title: v.name, description: v.page?.tagline ?? undefined } : {};
}

export default async function VendorPage({ params }: P) {
  const { locale, vendor: slug } = await params;
  setRequestLocale(locale);
  const v = await vendor(slug);
  if (!v) notFound();
  const items = await listings({ vendor: v.id });
  const t = await getTranslations("store");
  const tb = await getTranslations("businessTypes");
  const ts = await getTranslations("social");
  const format = await getFormatter();
  const supabase = await createClient();
  const tp = await getTranslations("portfolio");
  const [{ data: rating }, { data: rv }, user, { data: pf }] = await Promise.all([
    supabase.rpc("vendor_rating", { p_org: v.id }),
    supabase.from("reviews").select("id,rating,body,vendor_reply,created_at").eq("vendor_org_id", v.id).eq("hidden", false).order("created_at", { ascending: false }).limit(20),
    getUser(),
    supabase.from("portfolio_items").select("*").eq("org_id", v.id).eq("published", true).order("sort").order("created_at", { ascending: false }).limit(24),
  ]);
  const work = (pf ?? []) as PortfolioItem[];
  const { data: favRow } = user ? await supabase.from("favorites").select("org_id").eq("user_id", user.id).eq("org_id", v.id).maybeSingle() : { data: null };
  const score = ((rating ?? []) as { avg: number | null; count: number }[])[0];
  const reviews = (rv ?? []) as Review[];
  const mine = user ? (await getMyWorkspaces()).filter((w) => w.id !== v.id).map((w) => ({ id: w.id, name: w.name })) : [];
  const ta = await getTranslations("app");
  const cover = mediaUrl((v.page as { cover_path?: string | null } | null)?.cover_path);
  const logo = mediaUrl((v.page as { logo_path?: string | null } | null)?.logo_path);
  const types = v.business_types.filter((b) => b !== "customer").map((b) => tb(b)).join(" · ");
  const sections = [["products", ta("products")], ...(work.length ? [["work", ta("work")]] : []), ["reviews", ta("reviews")], ["about", ta("about")]] as const;

  return (
    <>
      <SiteHeader />
      <main id="main" className="pb-24">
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
            {v.page?.tagline && <p className="mt-1.5 text-lg text-ink-soft">{v.page.tagline}</p>}
            <ul className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.95rem]">
              {score && Number(score.count) > 0 && (
                <li><a href="#reviews" className="inline-flex items-center gap-1 font-semibold underline-offset-4 hover:underline"><IconStar className="size-4" />{Number(score.avg).toFixed(1)}
                  <span className="font-normal text-ink-soft">({ts("reviewsCount", { count: Number(score.count) })})</span></a></li>
              )}
              <li className="text-ink-soft">{types}</li>
              {(v.page?.service_areas?.length ?? 0) > 0 && <li className="inline-flex items-center gap-1 text-ink-soft"><IconPin className="size-4" />{v.page!.service_areas.join(" · ")}</li>}
            </ul>
            <div className="mt-4 flex flex-wrap gap-2">
              <a href="#contact" className="inline-flex h-9 items-center gap-1.5 rounded-full bg-paper px-3.5 text-sm font-semibold ring-1 ring-line hover:ring-ink"><IconChat className="size-4" />{ta("message")}</a>
              <ShareButton title={v.name} />
            </div>
          </div>
          <nav aria-label={v.name} className="sticky top-[calc(4rem+env(safe-area-inset-top))] z-30 mt-5 border-b border-line bg-paper/95 px-5 backdrop-blur sm:top-[72px] sm:px-2">
            <ul className="flex gap-1 overflow-x-auto">
              {sections.map(([id, label]) => <li key={id}><a href={`#${id}`} className="inline-flex h-12 items-center whitespace-nowrap border-b-[3px] border-transparent px-3 font-semibold text-ink-soft hover:border-ink hover:text-ink">{label}</a></li>)}
            </ul>
          </nav>
        </header>

        <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
          <section id="products" aria-labelledby="products-h" className="scroll-mt-36 pt-8">
            <h2 id="products-h" className="mb-5 text-[1.35rem] font-bold sm:text-2xl">{ta("products")}</h2>
            {items.length ? <ProductGrid items={items} locale={locale} showVendor={false} /> : <p className="text-ink-soft">{t("noOfferings")}</p>}
          </section>

          {work.length > 0 && (
            <section id="work" aria-labelledby="work" className="scroll-mt-36 pt-14">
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
            </section>
          )}

          <section id="reviews" aria-labelledby="reviews-h" className="scroll-mt-36 pt-14">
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
                    {r.vendor_reply && <p className="mt-3 border-s-[3px] border-wine ps-3 text-[0.95rem]"><span className="font-semibold">{ts("vendorReply")}:</span> {r.vendor_reply}</p>}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className="grid gap-10 pt-14 lg:grid-cols-[1fr_26rem]">
            <section id="about" aria-labelledby="about-h" className="scroll-mt-36">
              <h2 id="about-h" className="text-[1.35rem] font-bold sm:text-2xl">{ta("about")}</h2>
              {v.page?.about && <p className="mt-3 max-w-[62ch] whitespace-pre-line text-ink-soft">{v.page.about}</p>}
              {v.page?.website && (<a href={v.page.website} rel="noopener noreferrer nofollow" target="_blank" className="mt-3 inline-block font-semibold text-tunnel underline underline-offset-4" dir="ltr">{v.page.website.replace(/^https?:\/\//, "")}</a>)}
              <p className="mt-4 text-sm text-ink-soft">{v.vat_exempt ? t("exemptNote") : t("vatNote")}</p>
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
      <SiteFooter />
    </>
  );
}
