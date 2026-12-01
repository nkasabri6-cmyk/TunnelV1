import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";
import { OfferingList } from "@/components/store/offering-list";
import { listings, vendor } from "@/lib/data/store";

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
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-[1240px] px-5 pb-24 sm:px-8">
        <header className="mt-8 border-b-2 border-ink pb-8">
          <p className="text-ink-soft">{v.business_types.filter((b) => b !== "customer").map((b) => tb(b)).join(" · ")}</p>
          <h1 className="display mt-2 text-[clamp(2.8rem,7vw,5.5rem)] text-tunnel">{v.name}</h1>
          {v.page?.tagline && <p className="mt-3 text-xl">{v.page.tagline}</p>}
        </header>
        <div className="mt-10 grid gap-12 lg:grid-cols-[2fr_1fr]">
          <section aria-labelledby="offer">
            <h2 id="offer" className="mb-4 text-2xl font-extrabold">{t("offerings")}</h2>
            {items.length ? <OfferingList items={items} locale={locale} showVendor={false} /> : <p className="text-ink-soft">{t("noOfferings")}</p>}
          </section>
          <aside className="grid content-start gap-6">
            {v.page?.about && (<section><h2 className="text-lg font-bold">{t("about")}</h2><p className="mt-2 whitespace-pre-line text-ink-soft">{v.page.about}</p></section>)}
            {(v.page?.service_areas?.length ?? 0) > 0 && (<section><h2 className="text-lg font-bold">{t("areas")}</h2><p className="mt-2 text-ink-soft">{v.page!.service_areas.join(" · ")}</p></section>)}
            {v.page?.website && (<a href={v.page.website} rel="noopener noreferrer nofollow" target="_blank" className="font-semibold text-tunnel underline underline-offset-4" dir="ltr">{v.page.website.replace(/^https?:\/\//, "")}</a>)}
            <p className="text-sm text-ink-soft">{v.vat_exempt ? t("exemptNote") : t("vatNote")}</p>
          </aside>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
