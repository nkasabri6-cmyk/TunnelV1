import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { SearchBar } from "@/components/site/hero-search";
import { buttonClass } from "@/components/ui/button";
import { IconChevron } from "@/components/ui/icons";
import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";
import { getCategoryTree } from "@/lib/data/catalog";
import { portfolioUrl } from "@/lib/data/portfolio";
import { localName } from "@/lib/domain/localized";
import { categoryArt } from "@/lib/media";
import { hasCampaigns, hasOutdoor } from "@/lib/data/features";
import { createClient } from "@/lib/supabase/server";
import { HomeFeed } from "@/components/feed/home-feed";
import { SiteBanners } from "@/components/site/banner";

const QUICK = ["business-cards", "logo", "landing-pages", "product-photography", "signs", "page-management"];

export default async function Home({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, ta, tree, to, outdoor, campaigns, tc] = await Promise.all([getTranslations("home"), getTranslations("app"), getCategoryTree(), getTranslations("outdoor"), hasOutdoor(), hasCampaigns(), getTranslations("campaigns")]);
  const subCount = tree.reduce((n, c) => n + c.children.length, 0);
  const flat = tree.flatMap((c) => [c, ...c.children]);
  const quick = QUICK.map((s) => flat.find((c) => c.slug === s)).filter(Boolean) as typeof flat;
  // the hero shows real work from the businesses on TUNNEL (newest published portfolio items)
  const supabase = await createClient();
  const { data: work } = await supabase.from("portfolio_items").select("id,title,images").eq("published", true).order("created_at", { ascending: false }).limit(5);
  const shots = (work ?? []).filter((w) => w.images?.[0]).slice(0, 5);
  const action = locale === "he" ? "/search" : `/${locale}/search`;

  return (
    <>
      <SiteHeader search={false} />
      <main id="main">
        {/* Hero: white, the promise, one search, quick picks; real portfolio work on wide screens */}
        <section className="mx-auto grid max-w-[1240px] items-center gap-10 px-5 pt-8 pb-4 sm:px-8 sm:pt-14 lg:grid-cols-[1.05fr_1fr]">
          <div className="min-w-0">
            <h1 className="tn-marquee max-w-[15ch] text-[clamp(2.2rem,7vw,4rem)] font-extrabold leading-[1.02] tracking-[-0.02em]">{ta("heroTitle")}</h1>
            <p className="mt-4 max-w-[46ch] text-[1.05rem] text-ink-soft sm:text-lg">{ta("heroSub")}</p>
            <div className="mt-7 max-w-[36rem]">
              <SearchBar action={action} label={t("searchLabel")} placeholder={t("searchPlaceholder")} cta={t("searchCta")} />
            </div>
            <ul className="-mx-5 mt-4 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0" aria-label={ta("categories")}>
              {outdoor && <li className="shrink-0"><Link href="/outdoor" className="inline-flex h-9 items-center whitespace-nowrap rounded-full bg-mist px-3.5 text-sm font-semibold hover:bg-cream-deep">{to("title")}</Link></li>}
              {quick.map((c) => (
                <li key={c.id} className="shrink-0"><Link href={`/c/${c.slug}`} className="inline-flex h-9 items-center whitespace-nowrap rounded-full bg-mist px-3.5 text-sm font-semibold hover:bg-cream-deep">{localName(c, locale)}</Link></li>
              ))}
            </ul>
          </div>
          {shots.length >= 3 && (
            <div aria-hidden className="relative hidden h-[27rem] lg:block">
              {shots.slice(0, 4).map((w, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={w.id} src={portfolioUrl(w.images[0])} alt="" className={`absolute rounded-[18px] object-cover shadow-[0_18px_40px_-22px_rgb(34_34_34/0.45)] ${[
                  "start-0 top-4 h-56 w-[17rem]", "end-0 top-0 h-48 w-[15rem]", "start-[30%] bottom-0 h-52 w-[16rem]", "end-4 bottom-10 h-36 w-44"][i]}`} />
              ))}
            </div>
          )}
        </section>

        <SiteBanners placement="home_top" locale={locale} className="mx-auto mt-6 max-w-[1240px] px-5 sm:px-8" />

        {/* Categories: illustration tiles on a very light backdrop, names under them */}
        <section aria-labelledby="cats" className="mx-auto mt-10 max-w-[1240px] px-5 sm:mt-14 sm:px-8">
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="cats" className="tn-short text-[1.35rem] font-bold sm:text-2xl">{ta("categories")}</h2>
            <a href="#catalog" className="text-sm font-semibold text-tunnel hover:underline">{ta("allCategories")}</a>
          </div>
          <ul className="-mx-5 mt-4 grid auto-cols-[6.75rem] grid-flow-col gap-x-3 gap-y-5 overflow-x-auto px-5 pb-2 [scrollbar-width:none] sm:mx-0 sm:auto-cols-auto sm:grid-flow-row sm:grid-cols-6 sm:overflow-visible sm:px-0 lg:grid-cols-9">
            {tree.map((c) => (
              <li key={c.id}>
                <Link href={`/c/${c.slug}`} className="group block text-center">
                  <span className="block overflow-hidden rounded-[18px] bg-cream">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={categoryArt(c.slug)} alt="" loading="lazy" className="aspect-square w-full object-contain p-1.5 transition-transform duration-500 group-hover:scale-[1.06]" />
                  </span>
                  <span className="mt-2 block text-[0.9rem] font-semibold leading-tight">{localName(c, locale)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        {/* One marketing banner: quiet surface, image-led, a small burgundy tag */}
        <section className="mx-auto mt-12 max-w-[1240px] px-5 sm:mt-16 sm:px-8">
          <Link href="/c/billboards" className="group grid overflow-hidden rounded-[20px] bg-cream sm:grid-cols-[1fr_1.1fr]">
            <div className="flex flex-col justify-center gap-3 p-6 sm:p-10">
              <span className="w-fit rounded-full bg-wine px-2.5 py-1 text-xs font-bold text-paper">{ta("newTag")}</span>
              <h2 className="tn-short text-[1.6rem] font-bold leading-tight sm:text-3xl">{ta("promoTitle")}</h2>
              <p className="max-w-[40ch] text-ink-soft">{ta("promoBody")}</p>
              <span className="mt-2 inline-flex items-center gap-1 font-semibold text-tunnel">{ta("promoCta")}<IconChevron className="size-4" /></span>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={categoryArt("billboards")} alt="" className="h-48 w-full object-contain p-4 transition-transform duration-500 group-hover:scale-[1.03] sm:h-72" />
          </Link>
        </section>

        <SiteBanners placement="home_mid" locale={locale} className="mx-auto mt-12 max-w-[1240px] px-5 sm:px-8" />
        <HomeFeed locale={locale} />

        {/* Campaign Marketplace: one campaign, several businesses */}
        {campaigns && (
          <section className="mx-auto mt-14 max-w-[1240px] px-5 sm:px-8">
            <Link href="/campaigns/new" className="group grid items-center gap-6 overflow-hidden rounded-[24px] bg-tunnel p-6 text-paper sm:grid-cols-[1.2fr_1fr] sm:p-10" data-testid="campaign-banner">
              <div>
                <h2 className="tn-short text-[1.6rem] font-extrabold leading-tight sm:text-3xl">{tc("homeTitle")}</h2>
                <p className="mt-2 max-w-[48ch] text-paper/80">{tc("homeBody")}</p>
                <span className="mt-5 inline-flex h-11 items-center gap-1 rounded-full bg-accent px-5 font-bold text-on-accent">{tc("homeCta")}<IconChevron className="size-4" /></span>
              </div>
              <div aria-hidden className="grid grid-cols-3 gap-3">
                {["graphic-design", "photography", "print", "billboards", "social-media", "video-production"].map((k) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={k} src={categoryArt(k)} alt="" loading="lazy" className="aspect-square w-full rounded-[16px] bg-paper object-contain p-1 transition-transform duration-500 group-hover:scale-[1.03]" />
                ))}
              </div>
            </Link>
          </section>
        )}

        {/* Sell on TUNNEL: quiet, one line, one button */}
        <section className="mx-auto mt-16 max-w-[1240px] px-5 sm:px-8">
          <div className="flex flex-wrap items-center justify-between gap-5 border-y border-line py-8">
            <div>
              <h2 className="tn-short text-[1.35rem] font-bold sm:text-2xl">{t("sellTitle")}</h2>
              <p className="mt-1 max-w-[56ch] text-ink-soft">{t("sellBody")}</p>
            </div>
            <Link href="/sell" className={buttonClass("quiet")}>{t("sellCta")}</Link>
          </div>
        </section>

        {/* Full index of every field */}
        <section id="catalog" aria-labelledby="catalog-title" className="mx-auto my-16 max-w-[1240px] scroll-mt-24 px-5 sm:px-8">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 id="catalog-title" className="tn-short text-[1.35rem] font-bold sm:text-2xl">{ta("allCategories")}</h2>
            <p className="text-sm text-ink-soft">{t("categoriesSub", { top: tree.length, sub: subCount })}</p>
          </div>
          <ul className="mt-4 grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
            {tree.map((c) => (
              <li key={c.id} className="border-t border-line py-4">
                <Link href={`/c/${c.slug}`} className="font-bold hover:text-tunnel">{localName(c, locale)}</Link>
                <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[0.92rem] text-ink-soft">
                  {c.children.map((s) => <li key={s.id}><Link href={`/c/${s.slug}`} className="hover:text-ink hover:underline">{localName(s, locale)}</Link></li>)}
                </ul>
              </li>
            ))}
          </ul>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
