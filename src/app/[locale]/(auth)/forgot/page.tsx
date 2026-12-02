import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { AuthForm } from "@/components/auth/auth-form";

export const metadata: Metadata = { robots: { index: false } };

export default async function Forgot({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("auth");
  return (
    <>
      <h1 className="text-[2.2rem] font-extrabold leading-tight tracking-[-0.01em]">{t("forgotTitle")}</h1>
      <p className="mb-7 mt-2 text-ink-soft">{t("forgotSub")}</p>
      <AuthForm mode="forgot" />
    </>
  );
}
