"use client";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { IconHeart, IconHome, IconReceipt, IconSearch, IconUser } from "@/components/ui/icons";

/** Phone tab bar (Wolt-style): always reachable with the thumb, labels under icons, safe-area aware. */
export function BottomNav({ badge }: { badge?: number }) {
  const t = useTranslations("app");
  const path = usePathname();
  const tabs = [
    { href: "/", label: t("tabHome"), Icon: IconHome, on: path === "/" },
    { href: "/search", label: t("tabSearch"), Icon: IconSearch, on: path.startsWith("/search") || path.startsWith("/c/") },
    { href: "/orders", label: t("tabOrders"), Icon: IconReceipt, on: path.startsWith("/orders"), badge },
    { href: "/favorites", label: t("tabFavorites"), Icon: IconHeart, on: path.startsWith("/favorites") },
    { href: "/account", label: t("tabAccount"), Icon: IconUser, on: path.startsWith("/account") || path.startsWith("/messages") },
  ];
  return (
    <nav id="bottom-nav" aria-label="TUNNEL" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-paper/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
      <ul className="mx-auto grid h-16 max-w-md grid-cols-5">
        {tabs.map(({ href, label, Icon, on, badge: b }) => (
          <li key={href}>
            <Link href={href} aria-current={on ? "page" : undefined}
              className={`relative flex h-full flex-col items-center justify-center gap-0.5 text-[0.72rem] font-semibold ${on ? "text-tunnel" : "text-ink-soft"}`}>
              <span className={`grid h-7 w-12 place-items-center rounded-full transition-colors duration-200 ${on ? "bg-tunnel-tint" : ""}`}><Icon className="size-6" filled={on} /></span>
              {label}
              {!!b && <span className="absolute top-1.5 start-1/2 ms-2 grid h-5 min-w-5 place-items-center rounded-full bg-tunnel px-1 text-[0.68rem] font-bold text-paper">{b}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
