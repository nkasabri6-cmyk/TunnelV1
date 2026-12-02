import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { Inbox } from "@/components/social/inbox";
import { buyerWorkspaces } from "@/lib/data/customer";
import { requireProfile } from "@/lib/session";

export const metadata: Metadata = { robots: { index: false } };

export default async function CustomerMessages({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireProfile(locale, "/messages");
  const t = await getTranslations("app");
  const ws = await buyerWorkspaces();
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-3xl px-5 pt-6 pb-24 sm:px-8 sm:pt-10">
        <h1 className="text-[clamp(1.8rem,5vw,2.4rem)] font-extrabold leading-tight tracking-[-0.01em]">{t("myMessages")}</h1>
        {ws.map((w) => (
          <section key={w.id} className="mt-6">
            {ws.length > 1 && <h2 className="mb-2 text-sm font-semibold text-ink-soft">{w.name}</h2>}
            <div className="overflow-hidden rounded-[20px] bg-paper ring-1 ring-line"><Inbox slug={w.slug} orgId={w.id} locale={locale} hrefBase="/messages" /></div>
          </section>
        ))}
      </main>
    </>
  );
}
