import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Wordmark } from "@/components/brand/logo";
import { buttonClass } from "@/components/ui/button";
import { getProfile, isStaff } from "@/lib/session";
import { signOut } from "@/lib/actions/auth";
import { LocaleSwitcher } from "./locale-switcher";
import { MobileMenu } from "./mobile-menu";

const menuLink = "flex min-h-14 items-center rounded-[14px] px-3 hover:bg-ink/5";

/**
 * Public header. Mobile: logo, cart and a menu sheet (nothing can push the page wider than the screen).
 * Desktop (md+): the full row of links.
 */
export async function SiteHeader() {
  const t = await getTranslations("nav");
  const profile = await getProfile();
  return (
    <header className="sticky top-0 z-40 border-b border-transparent bg-paper/90 pt-[env(safe-area-inset-top)] backdrop-blur supports-[backdrop-filter]:bg-paper/75">
      <div className="mx-auto flex h-16 max-w-[1240px] items-center justify-between gap-3 ps-[max(1.25rem,env(safe-area-inset-left))] pe-[max(1.25rem,env(safe-area-inset-right))] sm:h-[72px] sm:px-8">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:rounded-lg focus:bg-paper focus:p-3">{t("skip")}</a>
        <Link href="/" className="shrink-0 text-tunnel" aria-label="TUNNEL">
          <Wordmark className="h-7 w-auto sm:h-9" />
        </Link>

        <nav aria-label="TUNNEL" className="hidden items-center gap-1 md:flex lg:gap-2">
          <Link href="/#catalog" className={buttonClass("ghost", "sm")}>{t("marketplace")}</Link>
          <Link href="/sell" className={buttonClass("ghost", "sm")}>{t("sell")}</Link>
          <LocaleSwitcher />
          {profile ? (
            <>
              {isStaff(profile) && <Link href="/admin" className={buttonClass("ghost", "sm")}>{t("admin")}</Link>}
              <Link href="/cart" className={buttonClass("ghost", "sm")}>{t("cart")}</Link>
              <Link href="/app" className={buttonClass("primary", "sm")}>{t("workspace")}</Link>
              <form action={signOut}><button className={buttonClass("ghost", "sm")}>{t("logout")}</button></form>
            </>
          ) : (
            <>
              <Link href="/login" className={buttonClass("ghost", "sm")}>{t("login")}</Link>
              <Link href="/signup" className={buttonClass("primary", "sm")}>{t("signup")}</Link>
            </>
          )}
        </nav>

        <div className="flex items-center gap-1 md:hidden">
          {profile ? (
            <Link href="/cart" className="grid size-11 place-items-center rounded-full text-ink hover:bg-ink/5">
              <span className="sr-only">{t("cart")}</span>
              <svg aria-hidden viewBox="0 0 24 24" className="size-6"><path d="M3 4h2l2.4 11.2a1.5 1.5 0 0 0 1.5 1.2h8.3a1.5 1.5 0 0 0 1.4-1.1L21 8H6.2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /><circle cx="9.5" cy="20" r="1.4" fill="currentColor" /><circle cx="17" cy="20" r="1.4" fill="currentColor" /></svg>
            </Link>
          ) : (
            <Link href="/login" className={buttonClass("ghost", "sm", "px-3")}>{t("login")}</Link>
          )}
          <MobileMenu label={t("menu")} closeLabel={t("closeMenu")}>
            <Link href="/#catalog" className={menuLink}>{t("marketplace")}</Link>
            <Link href="/sell" className={menuLink}>{t("sell")}</Link>
            {profile ? (
              <>
                <Link href="/app" className={menuLink}>{t("workspace")}</Link>
                <Link href="/cart" className={menuLink}>{t("cart")}</Link>
                {isStaff(profile) && <Link href="/admin" className={menuLink}>{t("admin")}</Link>}
              </>
            ) : (
              <>
                <Link href="/login" className={menuLink}>{t("login")}</Link>
                <Link href="/signup" className={buttonClass("primary", "lg", "mt-2 justify-center")}>{t("signup")}</Link>
              </>
            )}
            <div className="mt-4 flex items-center justify-between gap-3 border-t border-line px-3 pt-4 text-base font-medium">
              <span className="text-ink-soft">{t("language")}</span>
              <LocaleSwitcher />
            </div>
            {profile && (
              <form action={signOut} className="mt-1"><button className={`${menuLink} w-full text-base font-semibold text-ink-soft`}>{t("logout")}</button></form>
            )}
          </MobileMenu>
        </div>
      </div>
    </header>
  );
}
