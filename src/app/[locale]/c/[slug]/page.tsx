import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { buttonClass } from "@/components/ui/button";
import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";
import { getCategory } from "@/lib/data/catalog";
import { listings } from "@/lib/data/store";
import { OfferingList } from "@/components/store/offering-list";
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

  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-[1240px] px-5 pb-24 sm:px-8">
        <nav aria-label="breadcrumb" className="mt-6 text-sm text-ink-soft">
          <ol className="flex flex-wrap gap-2">
            <li><Link href="/#catalog" className="hover:text-tunnel">{t("breadcrumbHome")}</Link></li>
            {parent && (<><li aria-hidden>/</li><li><Link href={`/c/${parent.slug}`} className="hover:text-tunnel">{localName(parent, locale)}</Link></li></>)}
          </ol>
        </nav>
        <div className="mt-6 flex flex-wrap items-end justify-between gap-4 border-b-2 border-ink pb-5">
          <h1 className="display text-[clamp(2.6rem,7vw,5.2rem)] text-tunnel">{localName(category, locale)}</h1>
          <span className="text-ink-soft">{t(`kind_${category.offering_kind}`)}</span>
        </div>

        {children.length > 0 && (
          <section aria-labelledby="subs" className="mt-10">
            <h2 id="subs" className="text-lg font-bold">{t("subcategories")}</h2>
            <ul className="mt-4 flex flex-wrap gap-2.5">
              {children.map((c) => (
                <li key={c.id}>
                  <Link href={`/c/${c.slug}`} className="inline-flex h-11 items-center rounded-[var(--radius-chip)] border border-line bg-sheet px-5 font-medium hover:border-tunnel hover:text-tunnel">
                    {localName(c, locale)}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {items.length > 0 && <section className="mt-12"><OfferingList items={items} locale={locale} /></section>}

        {items.length === 0 && (
        <section className="mt-14 grid max-w-2xl gap-4 rounded-[var(--radius-panel)] border-2 border-dashed border-line p-8">
          <h2 className="text-2xl font-extrabold">{t("emptyTitle")}</h2>
          <p className="text-ink-soft">{t("emptyBody")}</p>
          <Link href="/sell" className={buttonClass("primary", "md", "justify-self-start")}>{t("emptyCta")}</Link>
        </section>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
