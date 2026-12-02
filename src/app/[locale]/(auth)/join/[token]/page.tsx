import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { AuthForm } from "@/components/auth/auth-form";
import { JoinForm } from "@/components/apply/join-form";
import { getProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { robots: { index: false } };

const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);

/** One-time invite for an approved business: create the account (with the applied email), then the workspace. */
export default async function Join({ params }: { params: Promise<{ locale: Locale; token: string }> }) {
  const { locale, token } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("apply");
  const supabase = await createClient();
  const { data } = /^[0-9a-f]{64}$/.test(token) ? await supabase.rpc("business_invite_info", { p_token: token }) : { data: null };
  const info = (data as { business_name: string; email_hint: string; valid: boolean }[] | null)?.[0];
  const h1 = "text-[2.2rem] font-extrabold leading-tight tracking-[-0.01em]";
  if (!info?.valid) {
    return (
      <>
        <h1 className={h1}>{t("inviteInvalidTitle")}</h1>
        <p className="mt-3 text-ink-soft">{t("inviteInvalidBody")}</p>
        <Link href="/sell" className="mt-6 inline-block font-semibold text-tunnel underline-offset-4 hover:underline">{t("title")}</Link>
      </>
    );
  }
  const profile = await getProfile();
  const next = `/join/${token}`;
  return (
    <>
      <p className="inline-flex rounded-full bg-mist px-3 py-1 text-sm font-semibold">{t("approvedTag")}</p>
      <h1 className={`mt-3 ${h1}`}>{t("joinTitle", { name: info.business_name })}</h1>
      {profile ? (
        <>
          <p className="mb-7 mt-2 text-ink-soft">{t("joinSub")}</p>
          <JoinForm token={token} suggested={slugify(info.business_name) || ""} />
          <p className="mt-4 text-sm text-ink-soft" dir="auto">{t("signedInAs", { email: profile.email })}</p>
        </>
      ) : (
        <>
          <p className="mb-7 mt-2 text-ink-soft">{t("joinCreate", { email: info.email_hint })}</p>
          <AuthForm mode="signup" next={next} />
        </>
      )}
    </>
  );
}
