import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Wordmark } from "@/components/brand/logo";
import { buttonClass } from "@/components/ui/button";
import { getProfile, isStaff } from "@/lib/session";
import { signOut } from "@/lib/actions/auth";
import { LocaleSwitcher } from "./locale-switcher";

export async function SiteHeader() {
  const t = await getTranslations("nav");
  const profile = await getProfile();
  return (
    <header className="mx-auto flex max-w-[1240px] items-center justify-between gap-4 px-5 py-5 sm:px-8">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:rounded-lg focus:bg-paper focus:p-3">{t("skip")}</a>
      <Link href="/" className="shrink-0 text-tunnel" aria-label="TUNNEL">
        <Wordmark className="h-8 w-auto sm:h-9" />
      </Link>
      <nav aria-label="TUNNEL" className="flex items-center gap-1 sm:gap-2">
        <Link href="/#catalog" className={buttonClass("ghost", "sm", "hidden md:inline-flex")}>{t("marketplace")}</Link>
        <Link href="/sell" className={buttonClass("ghost", "sm", "hidden md:inline-flex")}>{t("sell")}</Link>
        <LocaleSwitcher />
        {profile ? (
          <>
            {isStaff(profile) && <Link href="/admin" className={buttonClass("ghost", "sm", "hidden sm:inline-flex")}>{t("admin")}</Link>}
            <Link href="/cart" className={buttonClass("ghost", "sm")}>{t("cart")}</Link>
            <Link href="/app" className={buttonClass("primary", "sm")}>{t("workspace")}</Link>
            <form action={signOut}><button className={buttonClass("ghost", "sm")}>{t("logout")}</button></form>
          </>
        ) : (
          <>
            <Link href="/login" className={buttonClass("ghost", "sm")}>{t("login")}</Link>
            <Link href="/signup" className={buttonClass("primary", "sm", "hidden sm:inline-flex")}>{t("signup")}</Link>
          </>
        )}
      </nav>
    </header>
  );
}
