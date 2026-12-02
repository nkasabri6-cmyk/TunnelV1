import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { SearchBar } from "@/components/site/hero-search";
import { CometArc } from "@/components/brand/comet-arc";
import { buttonClass } from "@/components/ui/button";
import { IconChevron } from "@/components/ui/icons";
import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";
import { getCategoryTree } from "@/lib/data/catalog";
import { localName } from "@/lib/domain/localized";
import { categoryArt } from "@/lib/media";
import { HomeFeed } from "@/components/feed/home-feed";

export default async function Home({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("home");
  const ta = await getTranslations("app");
  const tree = await getCategoryTree();
  const subCount = tree.reduce((n, c) => n + c.children.length, 0);

  return (
    <>
      <SiteHeader search={false} />
      <main id="main">
        {/* Hero: warm cream band, the headline, the big search; on wide screens a collage of the category art */}
        <section className="relative overflow-hidden bg-cream">
          <div className="mx-auto grid max-w-[1240px] items-center gap-8 px-5 pt-8 pb-10 sm:px-8 sm:pt-12 lg:grid-cols-[1.15fr_1fr] lg:pb-14">
            <div className="min-w-0">
              <h1 className="display max-w-[16ch] text-[clamp(2.3rem,8.5vw,4.6rem)] text-tunnel">{ta("heroTitle")}</h1>
              <p className="mt-4 max-w-[52ch] text-[1.05rem] text-ink-soft sm:text-lg">{ta("heroSub")}</p>
              <div className="mt-6 max-w-[38rem]">
                <SearchBar action={locale === "he" ? "/search" : `/${locale}/search`} label={t("searchLabel")} placeholder={t("searchPlaceholder")} cta={t("searchCta")} />
              </div>
            </div>
            <div aria-hidden className="relative hidden h-[22rem] lg:block">
              <CometArc className="absolute -top-4 start-0 h-auto w-full text-tunnel/25" />
              {[["print", "top-6 start-6 -rotate-6"], ["photography", "top-24 end-0 rotate-3"], ["signage", "bottom-0 start-20 rotate-2"]].map(([slug, pos]) => (
                <div key={slug} className={`absolute w-56 rounded-[24px] bg-paper p-3 shadow-[var(--shadow-float)] ${pos}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={categoryArt(slug)} alt="" className="w-full" />
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Visual categories */}
        <section aria-labelledby="cats" className="mx-auto mt-10 max-w-[1240px] px-5 sm:px-8">
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="cats" className="text-2xl font-extrabold sm:text-[1.7rem]">{ta("categories")}</h2>
            <a href="#catalog" className="text-sm font-semibold text-tunnel hover:underline">{ta("allCategories")}</a>
          </div>
          <ul className="-mx-5 mt-4 grid auto-cols-[7.25rem] grid-flow-col grid-rows-[auto_auto] gap-3 overflow-x-auto px-5 pb-2 [scrollbar-width:thin] sm:mx-0 sm:auto-cols-auto sm:grid-flow-row sm:grid-cols-4 sm:grid-rows-none sm:overflow-visible sm:px-0 lg:grid-cols-6">
            {tree.map((c) => (
              <li key={c.id}>
                <Link href={`/c/${c.slug}`} className="group block rounded-[20px] bg-cream p-2 pb-3 transition-colors hover:bg-cream-deep">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={categoryArt(c.slug)} alt="" loading="lazy" className="aspect-[16/11] w-full transition-transform duration-300 group-hover:scale-[1.04]" />
                  <span className="mt-1 block px-1 text-center text-[0.92rem] font-bold leading-tight sm:text-base">{localName(c, locale)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        {/* Two banners about real things on the platform */}
        <section className="mx-auto mt-10 grid max-w-[1240px] gap-4 px-5 sm:px-8 md:grid-cols-[1.4fr_1fr]">
          <Link href="/c/billboards" className="group relative flex min-h-56 overflow-hidden rounded-[24px] bg-wine p-6 pb-28 text-paper sm:min-h-48 sm:p-8 sm:pb-8">
            <div className="relative z-[1] max-w-[22rem] sm:max-w-[55%]">
              <h2 className="text-2xl font-extrabold leading-tight sm:text-3xl">{ta("promoTitle")}</h2>
              <p className="mt-2 text-paper/85">{ta("promoBody")}</p>
              <span className="mt-5 inline-flex h-11 items-center gap-1 rounded-full bg-paper px-5 font-bold text-wine">{ta("promoCta")}<IconChevron className="size-4" /></span>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={categoryArt("billboards")} alt="" className="pointer-events-none absolute -bottom-8 -end-4 w-44 opacity-95 transition-transform duration-300 group-hover:-translate-y-1 sm:-bottom-6 sm:-end-6 sm:w-80" />
          </Link>
          <Link href="/orders" className="group flex min-h-48 flex-col justify-between rounded-[24px] bg-tunnel p-6 text-paper sm:p-8">
            <div>
              <h2 className="text-2xl font-extrabold leading-tight">{ta("againPromoTitle")}</h2>
              <p className="mt-2 text-paper/85">{ta("againPromoBody")}</p>
            </div>
            <span className="mt-5 inline-flex h-11 w-fit items-center gap-1 rounded-full bg-paper px-5 font-bold text-tunnel">{ta("myOrders")}<IconChevron className="size-4" /></span>
          </Link>
        </section>

        <HomeFeed locale={locale} />

        {/* Sell on TUNNEL */}
        <section className="mx-auto mt-16 max-w-[1240px] px-5 sm:px-8">
          <div className="grid gap-6 rounded-[24px] border-2 border-ink p-6 sm:p-10 md:grid-cols-[1fr_auto] md:items-center">
            <div>
              <h2 className="display text-3xl sm:text-4xl">{t("sellTitle")}</h2>
              <p className="mt-3 max-w-[52ch] text-lg text-ink-soft">{t("sellBody")}</p>
            </div>
            <Link href="/sell" className={buttonClass("primary", "lg")}>{t("sellCta")}</Link>
          </div>
        </section>

        {/* Full index of every field */}
        <section id="catalog" aria-labelledby="catalog-title" className="mx-auto my-16 max-w-[1240px] scroll-mt-24 px-5 sm:px-8">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-3">
            <h2 id="catalog-title" className="text-2xl font-extrabold sm:text-[1.7rem]">{ta("allCategories")}</h2>
            <p className="text-sm text-ink-soft">{t("categoriesSub", { top: tree.length, sub: subCount })}</p>
          </div>
          <ul className="grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
            {tree.map((c) => (
              <li key={c.id} className="border-b border-line py-4">
                <Link href={`/c/${c.slug}`} className="text-lg font-bold hover:text-tunnel">{localName(c, locale)}</Link>
                <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[0.92rem] text-ink-soft">
                  {c.children.map((s) => <li key={s.id}><Link href={`/c/${s.slug}`} className="hover:text-tunnel hover:underline">{localName(s, locale)}</Link></li>)}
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
