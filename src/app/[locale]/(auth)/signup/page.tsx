import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { AuthForm } from "@/components/auth/auth-form";
import { getUser } from "@/lib/session";

type P = { params: Promise<{ locale: Locale }>; searchParams: Promise<{ next?: string; error?: string }> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "auth" });
  return { title: t("signupTitle"), robots: { index: false } };
}

export default async function Page({ params, searchParams }: P) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { next, error } = await searchParams;
  if (await getUser()) redirect({ href: next?.startsWith("/") && !next.startsWith("//") ? next : "/app", locale });
  const t = await getTranslations("auth");
  return (
    <>
      <h1 className="display text-5xl text-tunnel">{t("signupTitle")}</h1>
      <p className="mb-8 mt-3 text-ink-soft">{t("loginSub")}</p>
      <AuthForm mode="signup" next={next} initialError={error === "confirmFailed" ? "confirmFailed" : undefined} />
    </>
  );
}
