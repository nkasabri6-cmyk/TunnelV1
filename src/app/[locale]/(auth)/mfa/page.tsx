import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { MfaChallenge } from "@/components/auth/mfa";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { robots: { index: false } };

/** Second step of signing in, for accounts with two-step verification. */
export default async function Mfa({ params, searchParams }: { params: Promise<{ locale: Locale }>; searchParams: Promise<{ next?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const raw = (await searchParams).next ?? "/";
  const next = raw.startsWith("/") && !raw.startsWith("//") ? raw : "/";
  const supabase = await createClient();
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (!aal || aal.nextLevel !== "aal2" || aal.currentLevel === "aal2") redirect({ href: next, locale });
  const t = await getTranslations("mfa");
  return (
    <div className="grid gap-4">
      <h1 className="text-3xl font-extrabold">{t("challengeTitle")}</h1>
      <p className="text-ink-soft">{t("challengeLead")}</p>
      <MfaChallenge next={`/${locale}${next === "/" ? "" : next}`} />
    </div>
  );
}
