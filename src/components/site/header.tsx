import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Wordmark } from "@/components/brand/logo";
import { buttonClass } from "@/components/ui/button";
import { IconBag, IconBell, IconHeart, IconImage, IconReceipt, IconSearch, IconUser } from "@/components/ui/icons";
import { hasCreativeNetwork, hasEmailCenter } from "@/lib/data/features";
import { getProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { LocaleSwitcher } from "./locale-switcher";
import { BottomNav } from "./bottom-nav";

/**
 * Customer app header (Wolt-like): logo, search, orders, favorites, cart. On phones the header keeps only
 * the logo and the cart; everything else lives in the bottom tab bar. No business jargon here — the
 * Business Center is reached from the account page.
 */
export async function SiteHeader({ search = true }: { search?: boolean }) {
  const t = await getTranslations("app");
  const n = await getTranslations("nav");
  const profile = await getProfile();
  let cart = 0, unread = 0;
  const notifications = !!profile && (await hasEmailCenter());
  if (profile) {
    const supabase = await createClient();
    const [{ count }, n2] = await Promise.all([
      supabase.from("cart_items").select("id", { count: "exact", head: true }).eq("user_id", profile.id),
      notifications ? supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", profile.id).is("read_at", null) : Promise.resolve({ count: 0 }),
    ]);
    cart = count ?? 0; unread = n2.count ?? 0;
  }
  const cartLink = (
    <Link href="/cart" aria-label={t("cartCount", { count: cart })} className="relative grid size-11 place-items-center rounded-full text-ink hover:bg-mist">
      <IconBag className="size-6" />
      {cart > 0 && <span className="absolute -top-0.5 -end-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-tunnel px-1 text-[0.7rem] font-bold text-paper">{cart}</span>}
    </Link>
  );
  return (
    <>
      <header className="sticky top-0 z-40 border-b border-line/70 bg-paper/92 pt-[env(safe-area-inset-top)] backdrop-blur supports-[backdrop-filter]:bg-paper/80">
        <div className="mx-auto flex h-16 max-w-[1240px] items-center gap-3 ps-[max(1.25rem,env(safe-area-inset-left))] pe-[max(1.25rem,env(safe-area-inset-right))] sm:h-[72px] sm:gap-5 sm:px-8">
          <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:rounded-lg focus:bg-paper focus:p-3">{n("skip")}</a>
          <Link href="/" className="shrink-0 text-tunnel" aria-label="TUNNEL"><Wordmark className="h-7 w-auto sm:h-8" /></Link>

          {search && (
            <form action="/search" role="search" className="hidden flex-1 md:block">
              <label className="flex h-11 max-w-md items-center gap-2 rounded-full bg-mist px-4 text-ink-soft focus-within:ring-2 focus-within:ring-tunnel">
                <IconSearch className="size-5 shrink-0" />
                <span className="sr-only">{t("tabSearch")}</span>
                <input name="q" type="search" placeholder={t("searchShort")} className="h-full w-0 min-w-0 flex-1 bg-transparent text-ink placeholder:text-ink-soft focus:outline-none" />
              </label>
            </form>
          )}
          <div className="flex-1 md:hidden" />

          <nav aria-label="TUNNEL" className="hidden items-center gap-1 md:flex">
            {(await hasCreativeNetwork()) && <Link href="/work" className={buttonClass("ghost", "sm", "gap-1.5")}><IconImage className="size-5" />{(await getTranslations("network"))("navWork")}</Link>}
            <Link href="/orders" className={buttonClass("ghost", "sm", "gap-1.5")}><IconReceipt className="size-5" />{t("tabOrders")}</Link>
            <Link href="/favorites" className={buttonClass("ghost", "sm", "gap-1.5")}><IconHeart className="size-5" />{t("tabFavorites")}</Link>
            <LocaleSwitcher />
          </nav>
          <Link href="/favorites" aria-label={t("tabFavorites")} className="grid size-11 place-items-center rounded-full text-ink hover:bg-mist md:hidden"><IconHeart className="size-6" /></Link>
          {notifications && (
            <Link href="/notifications" aria-label={t("notifications", { count: unread })} className="relative grid size-11 place-items-center rounded-full text-ink hover:bg-mist">
              <IconBell className="size-6" />
              {unread > 0 && <span className="absolute top-2 end-2 size-2.5 rounded-full bg-wine ring-2 ring-paper" data-testid="unread-dot" />}
            </Link>
          )}
          {cartLink}
          {profile ? (
            <Link href="/account" className="hidden size-11 place-items-center rounded-full bg-mist text-ink hover:bg-cream-deep md:grid" aria-label={t("accountTitle")}><IconUser className="size-6" /></Link>
          ) : (
            <Link href="/login" className={buttonClass("primary", "sm", "hidden md:inline-flex")}>{n("login")}</Link>
          )}
        </div>
      </header>
      <BottomNav />
    </>
  );
}
