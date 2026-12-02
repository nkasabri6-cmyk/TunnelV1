import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { AuthForm } from "@/components/auth/auth-form";
import { getUser } from "@/lib/session";

export const metadata: Metadata = { robots: { index: false } };

/** Reached from the recovery link (/auth/confirm signs the person in first). */
export default async function Reset({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("auth");
  const user = await getUser();
  return (
    <>
      <h1 className="text-[2.2rem] font-extrabold leading-tight tracking-[-0.01em]">{t("resetTitle")}</h1>
      {user ? (<><p className="mb-7 mt-2 text-ink-soft">{t("resetSub")}</p><AuthForm mode="reset" /></>)
        : <p className="mt-3 text-ink-soft">{t("resetExpired")} <Link href="/forgot" className="font-semibold text-tunnel underline">{t("forgotTitle")}</Link></p>}
    </>
  );
}
