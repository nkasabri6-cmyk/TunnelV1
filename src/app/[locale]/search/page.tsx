import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";
import { searchCategories } from "@/lib/data/catalog";
import { localName } from "@/lib/domain/localized";
import { SearchBar } from "@/components/site/hero-search";

export default async function SearchPage({ params, searchParams }: { params: Promise<{ locale: Locale }>; searchParams: Promise<{ q?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const q = ((await searchParams).q ?? "").slice(0, 80).trim();
  const t = await getTranslations("search");
  const th = await getTranslations("home");
  const results = q ? await searchCategories(q) : [];

  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-[1240px] px-5 pb-24 sm:px-8">
        <div className="mt-6 max-w-2xl">
          <SearchBar action={locale === "he" ? "/search" : `/${locale}/search`} label={th("searchLabel")} placeholder={th("searchPlaceholder")} cta={th("searchCta")} defaultValue={q} size="md" />
        </div>
        <h1 className="mt-10 text-3xl font-extrabold">{q ? t("resultsFor", { q }) : t("title")}</h1>
        {!q && <p className="mt-3 text-ink-soft">{t("empty")}</p>}
        {q && results.length === 0 && (
          <p className="mt-3 text-ink-soft">{t("noResults", { q })} <Link href="/#catalog" className="font-semibold text-tunnel underline underline-offset-4">{th("categoriesTitle")}</Link></p>
        )}
        <ul className="mt-6 divide-y divide-line border-y border-line">
          {results.map((r) => (
            <li key={r.id}>
              <Link href={`/c/${r.slug}`} className="flex items-baseline justify-between gap-4 py-4 hover:text-tunnel">
                <span className="text-xl font-bold">{localName(r, locale)}</span>
                {r.parent && <span className="text-sm text-ink-soft">{localName(r.parent, locale)}</span>}
              </Link>
            </li>
          ))}
        </ul>
      </main>
      <SiteFooter />
    </>
  );
}
