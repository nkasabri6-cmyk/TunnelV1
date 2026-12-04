import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { Wordmark } from "@/components/brand/logo";
import { buttonClass } from "@/components/ui/button";
import { signOut } from "@/lib/actions/auth";

export const metadata: Metadata = { robots: { index: false } };

/** Shown to a signed-in person whose account TUNNEL staff suspended. */
export default async function Suspended({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("sadmin");
  return (
    <main id="main" className="mx-auto grid min-h-[70vh] max-w-xl content-center px-5 py-16">
      <Wordmark className="h-7 w-auto text-tunnel" />
      <h1 className="mt-8 text-3xl font-extrabold">{t("suspendedTitle")}</h1>
      <p className="mt-3 text-ink-soft">{t("suspendedBody")}</p>
      <form action={signOut} className="mt-8"><button className={buttonClass("quiet")}>{t("signOut")}</button></form>
    </main>
  );
}
