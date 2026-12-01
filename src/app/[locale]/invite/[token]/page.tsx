import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { Wordmark } from "@/components/brand/logo";
import { buttonClass } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { SubmitButton } from "@/components/ui/submit-button";
import { acceptInvitation } from "@/lib/actions/workspace";
import { getProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export const metadata = { robots: { index: false } };

export default async function InvitePage({ params, searchParams }: { params: Promise<{ locale: Locale; token: string }>; searchParams: Promise<{ error?: string }> }) {
  const { locale, token } = await params;
  setRequestLocale(locale);
  const { error } = await searchParams;
  const t = await getTranslations("invite");
  const te = await getTranslations("errors");
  const tr = await getTranslations("roles");
  const tn = await getTranslations("nav");
  const profile = await getProfile();
  const next = `/invite/${token}`;

  let body: React.ReactNode;
  if (!profile) {
    body = (
      <>
        <p className="text-lg">{t("loginToView")}</p>
        <div className="flex flex-wrap gap-3">
          <Link href={`/login?next=${encodeURIComponent(next)}`} className={buttonClass("primary")}>{tn("login")}</Link>
          <Link href={`/signup?next=${encodeURIComponent(next)}`} className={buttonClass("ghost")}>{tn("signup")}</Link>
        </div>
      </>
    );
  } else {
    const supabase = await createClient();
    const { data } = /^[a-f0-9]{48}$/.test(token) ? await supabase.rpc("invitation_preview", { p_token: token }) : { data: null };
    const inv = (data as { org_name: string; role_key: string; role_name: string; email: string; expired: boolean }[] | null)?.[0];
    if (!inv) body = <Notice tone="bad">{t("notFound")}</Notice>;
    else if (inv.expired) body = <Notice tone="warn">{t("expired")}</Notice>;
    else
      body = (
        <>
          <p className="text-xl">{t("body", { org: inv.org_name, role: tr.has(inv.role_key) ? tr(inv.role_key) : inv.role_name })}</p>
          <p className="text-ink-soft">{t("forEmail", { email: inv.email })}</p>
          {error && <Notice tone="bad">{te(error in { inviteWrongEmail: 1, inviteExpired: 1, forbidden: 1 } ? error : "generic")}</Notice>}
          <form action={acceptInvitation}>
            <input type="hidden" name="token" value={token} />
            <SubmitButton>{t("accept")}</SubmitButton>
          </form>
        </>
      );
  }

  return (
    <main id="main" className="mx-auto grid min-h-dvh max-w-xl content-center gap-6 px-6 py-16">
      <Link href="/" className="text-tunnel" aria-label="TUNNEL"><Wordmark className="h-9 w-auto" /></Link>
      <h1 className="display text-5xl">{t("title")}</h1>
      {body}
    </main>
  );
}
