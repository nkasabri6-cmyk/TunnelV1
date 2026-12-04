import { hasOutdoor } from "@/lib/data/features";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { SiteBanners } from "@/components/site/banner";
import type { Locale } from "@/i18n/routing";
import { buttonClass } from "@/components/ui/button";
import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";
import { getCategory } from "@/lib/data/catalog";
import { listings } from "@/lib/data/store";
import { ProductGrid } from "@/components/store/product-grid";
import { categoryArt } from "@/lib/media";
import { localName } from "@/lib/domain/localized";

type P = { params: Promise<{ locale: Locale; slug: string }> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { locale, slug } = await params;
  const found = await getCategory(slug);
  return found ? { title: localName(found.category, locale) } : {};
}

export default async function CategoryPage({ params }: P) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const found = await getCategory(slug);
  if (!found) notFound();
  const { category, parent, children } = found;
  const t = await getTranslations("category");
  const items = await listings({ category: category.id });

  const ta = await getTranslations("app");
  const tq = await getTranslations("orders");
  const to = await getTranslations("outdoor");
  const art = categoryArt(category.slug === "billboards" ? "billboards" : (parent ?? category).slug);
  const siblings = parent ? (await getCategory(parent.slug))!.children : children;

  return (
    <>
      <SiteHeader />
      <main id="main" className="pb-24">
        <section>
          <div className="mx-auto grid max-w-[1240px] items-center gap-4 px-5 pt-5 pb-4 sm:px-8 sm:pt-8 md:grid-cols-[1fr_16rem]">
            <div className="min-w-0">
              <nav aria-label="breadcrumb" className="text-sm text-ink-soft">
                <ol className="flex flex-wrap gap-2">
                  <li><Link href="/" className="hover:text-tunnel">{t("breadcrumbHome")}</Link></li>
                  {parent && (<><li aria-hidden>/</li><li><Link href={`/c/${parent.slug}`} className="hover:text-tunnel">{localName(parent, locale)}</Link></li></>)}
                </ol>
              </nav>
              <h1 className="mt-3 text-[clamp(2rem,6vw,3.2rem)] font-extrabold leading-tight tracking-[-0.01em]">{localName(category, locale)}</h1>
              <p className="mt-2 text-ink-soft">{t(`kind_${category.offering_kind}`)}</p>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={art} alt="" className="hidden w-full rounded-[20px] bg-cream p-3 md:block" />
          </div>
          <SiteBanners placement="category" categoryId={category.id} locale={locale} className="mx-auto max-w-[1240px] px-5 pb-4 sm:px-8" />
          {siblings.length > 0 && (
            <nav aria-label={t("subcategories")} className="mx-auto max-w-[1240px] pb-4">
              <ul className="flex gap-2 overflow-x-auto px-5 pb-1 sm:px-8">
                {siblings.map((c) => (
                  <li key={c.id}>
                    <Link href={`/c/${c.slug}`} aria-current={c.id === category.id ? "page" : undefined}
                      className={`inline-flex h-10 items-center whitespace-nowrap rounded-full px-4 text-[0.95rem] font-semibold transition-colors ${c.id === category.id ? "bg-ink text-paper" : "bg-paper ring-1 ring-line hover:ring-ink"}`}>
                      {localName(c, locale)}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </section>

        <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
          {["billboards", "digital-screens", "signage"].includes(category.slug) && (await hasOutdoor()) && (
            <Link href="/outdoor" className="mt-6 flex items-center gap-5 rounded-[24px] bg-cream p-5 hover:ring-1 hover:ring-ink sm:p-6" data-testid="outdoor-banner">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/outdoor/billboard.svg" alt="" className="hidden h-24 w-32 rounded-[14px] object-cover sm:block" />
              <span className="min-w-0 flex-1"><span className="block text-xl font-extrabold">{to("title")}</span><span className="block text-ink-soft">{to("sub")}</span></span>
              <span className="inline-flex h-11 shrink-0 items-center rounded-full bg-tunnel px-5 font-semibold text-paper">{to("openMap")}</span>
            </Link>
          )}
          {items.length > 0 && <section className="mt-8"><ProductGrid items={items} locale={locale} /></section>}

          {items.length === 0 && (
            <section className="mt-10 grid max-w-2xl gap-4 rounded-[24px] bg-cream p-8">
              <h2 className="text-2xl font-extrabold">{t("emptyTitle")}</h2>
              <p className="text-ink-soft">{t("emptyBody")}</p>
              <Link href="/sell" className={buttonClass("primary", "md", "justify-self-start")}>{t("emptyCta")}</Link>
            </section>
          )}

          <section className="mt-14 flex flex-wrap items-center justify-between gap-4 rounded-[20px] bg-cream p-6 sm:p-8">
            <div>
              <h2 className="text-xl font-bold">{tq("requestQuote")}</h2>
              <p className="mt-1 text-ink-soft">{tq("requestsIntro")}</p>
            </div>
            <Link href={`/request?category=${category.id}`} className={buttonClass("primary")}>{tq("newRfq")}</Link>
          </section>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
