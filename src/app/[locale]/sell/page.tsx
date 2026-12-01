import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link, redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";
import { buttonClass } from "@/components/ui/button";
import { can, getMyWorkspaces, getUser } from "@/lib/session";

/** Public entry to vendor onboarding. Signed-in users go straight to their workspace's application. */
export default async function SellEntry({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (await getUser()) {
    const ws = (await getMyWorkspaces()).find((w) => can(w, "vendor.manage"));
    redirect({ href: ws ? `/app/${ws.slug}/sell` : "/app/new?next=sell", locale });
  }
  const t = await getTranslations("home");
  const ts = await getTranslations("sell");
  const n = await getTranslations("nav");
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-[1240px] px-5 pb-24 pt-10 sm:px-8">
        <h1 className="display max-w-[12ch] text-[clamp(3rem,8vw,6.5rem)] text-tunnel">{t("sellTitle")}</h1>
        <p className="mt-6 max-w-[56ch] text-xl text-ink-soft">{t("sellBody")}</p>
        <p className="mt-4 max-w-[56ch] text-ink-soft">{ts("intro")}</p>
        <div className="mt-10 flex flex-wrap gap-3">
          <Link href="/signup?next=/sell" className={buttonClass("primary")}>{t("sellCta")}</Link>
          <Link href="/login?next=/sell" className={buttonClass("ghost")}>{n("login")}</Link>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
