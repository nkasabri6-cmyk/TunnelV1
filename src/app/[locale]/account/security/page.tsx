import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { MfaSettings } from "@/components/auth/mfa";
import { SiteHeader } from "@/components/site/header";
import { requireProfile } from "@/lib/session";

export const metadata: Metadata = { robots: { index: false } };

export default async function Security({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireProfile(locale, "/account/security");
  const t = await getTranslations("mfa");
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-xl px-5 pt-8 pb-24">
        <Link href="/account" className="text-sm font-semibold text-tunnel hover:underline">← {t("back")}</Link>
        <h1 className="mt-3 text-3xl font-extrabold">{t("title")}</h1>
        <p className="mt-2 text-ink-soft">{t("lead")}</p>
        <div className="mt-6"><MfaSettings /></div>
      </main>
    </>
  );
}
