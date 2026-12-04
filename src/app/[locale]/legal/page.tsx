import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { SiteFooter } from "@/components/site/footer";
import { SiteHeader } from "@/components/site/header";
import { LEGAL_ORDER } from "@/lib/domain/legal-drafts";

export default async function LegalIndex({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("legal");
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-3xl px-5 pb-24 pt-8 sm:px-8">
        <h1 className="display text-4xl text-tunnel [overflow-wrap:anywhere] sm:text-5xl">{t("indexTitle")}</h1>
        <p className="mt-4 text-ink-soft">{t("indexIntro")}</p>
        <ul className="mt-8 grid gap-2 sm:grid-cols-2" data-testid="legal-index">
          {LEGAL_ORDER.map((k) => <li key={k}><Link href={`/legal/${k}`} className="block rounded-[14px] bg-sheet p-4 font-semibold ring-1 ring-line hover:bg-ink/5">{t(k)}</Link></li>)}
        </ul>
      </main>
      <SiteFooter />
    </>
  );
}
