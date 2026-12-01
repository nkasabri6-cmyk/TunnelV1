import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { CometArc } from "@/components/brand/comet-arc";
import { buttonClass } from "@/components/ui/button";
import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";
import { getCategoryTree } from "@/lib/data/catalog";
import { localName } from "@/lib/domain/localized";

export default async function Home({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("home");
  const tc = await getTranslations("category");
  const tree = await getCategoryTree();
  const subCount = tree.reduce((n, c) => n + c.children.length, 0);

  return (
    <>
      <SiteHeader />
      <main id="main">
        {/* Hero: the headline, then the brand's comet arc landing on the search */}
        <section className="mx-auto max-w-[1240px] px-5 pt-10 sm:px-8 sm:pt-16">
          <h1 className="display max-w-[14ch] whitespace-pre-line text-[clamp(3.1rem,9vw,7.6rem)] text-tunnel">
            {t("heroTitle")}
          </h1>
          <p className="mt-7 max-w-[56ch] text-lg text-ink-soft sm:text-xl">{t("heroSub")}</p>

          <div className="relative mt-6 sm:mt-2">
            <CometArc className="pointer-events-none h-24 w-full text-tunnel sm:h-40" />
            <form action={locale === "he" ? "/search" : `/${locale}/search`} role="search"
              className="relative -mt-3 flex flex-col gap-3 rounded-[var(--radius-panel)] bg-tunnel p-3 sm:-mt-6 sm:flex-row sm:items-center sm:p-3.5">
              <label htmlFor="q" className="sr-only">{t("searchLabel")}</label>
              <input id="q" name="q" type="search" required minLength={2} placeholder={t("searchPlaceholder")}
                className="h-14 flex-1 rounded-[12px] bg-paper px-5 text-lg text-ink placeholder:text-ink-soft/70 focus:outline-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-paper" />
              <button className={buttonClass("inverse", "md", "h-14 px-8 text-lg")}>{t("searchCta")}</button>
            </form>
          </div>
          <p className="mt-4 max-w-[70ch] text-sm text-ink-soft">{t("earlyAccess")}</p>
        </section>

        {/* Catalog index: typographic, not a card grid */}
        <section id="catalog" aria-labelledby="catalog-title" className="mx-auto mt-24 max-w-[1240px] scroll-mt-6 px-5 sm:px-8">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b-2 border-ink pb-4">
            <h2 id="catalog-title" className="display text-5xl sm:text-6xl">{t("categoriesTitle")}</h2>
            <p className="text-ink-soft">{t("categoriesSub", { top: tree.length, sub: subCount })}</p>
          </div>
          <ul className="grid md:grid-cols-2 md:gap-x-12">
            {tree.map((c) => (
              <li key={c.id} className="border-b border-line py-6">
                <div className="flex items-baseline justify-between gap-4">
                  <Link href={`/c/${c.slug}`} className="text-[1.65rem] font-extrabold leading-tight text-ink decoration-tunnel decoration-[3px] underline-offset-[6px] hover:text-tunnel hover:underline">
                    {localName(c, locale)}
                  </Link>
                  <span className="shrink-0 text-sm text-ink-soft">{tc(`kind_${c.offering_kind}`)}</span>
                </div>
                <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-[0.95rem] text-ink-soft">
                  {c.children.map((s) => (
                    <li key={s.id}>
                      <Link href={`/c/${s.slug}`} className="hover:text-tunnel hover:underline underline-offset-4">{localName(s, locale)}</Link>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </section>

        {/* Two ways in */}
        <section className="mx-auto mt-24 grid max-w-[1240px] gap-4 px-5 sm:px-8 md:grid-cols-2">
          <div className="grid content-between gap-10 rounded-[var(--radius-panel)] border-2 border-ink p-8 sm:p-10">
            <div>
              <h2 className="display text-4xl sm:text-5xl">{t("buyTitle")}</h2>
              <p className="mt-4 max-w-[46ch] text-lg text-ink-soft">{t("buyBody")}</p>
            </div>
            <Link href="/signup" className={buttonClass("primary", "md", "justify-self-start")}>{t("buyCta")}</Link>
          </div>
          <div className="grid content-between gap-10 rounded-[var(--radius-panel)] bg-tunnel p-8 text-paper sm:p-10">
            <div>
              <h2 className="display text-4xl sm:text-5xl">{t("sellTitle")}</h2>
              <p className="mt-4 max-w-[46ch] text-lg text-paper/85">{t("sellBody")}</p>
            </div>
            <Link href="/sell" className={buttonClass("inverse", "md", "justify-self-start")}>{t("sellCta")}</Link>
          </div>
        </section>

        <section className="mx-auto my-24 max-w-[1240px] px-5 sm:px-8">
          <h2 className="max-w-[24ch] text-3xl font-extrabold sm:text-4xl">{t("osTitle")}</h2>
          <p className="mt-4 max-w-[60ch] text-lg text-ink-soft">{t("osBody")}</p>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
