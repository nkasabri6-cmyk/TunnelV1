import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { IS_DEMO } from "@/lib/demo/config";
import { DEMO_ACCOUNTS } from "@/lib/demo/accounts";
import { getProfile } from "@/lib/session";
import { SwitchButton } from "@/components/demo/demo-forms";

const QUICK = ["business_customer", "customer", "print_owner", "print_sales", "print_production", "designer_owner", "agency_owner", "super_admin", "platform_support"];

/** Floating "Demo" button on every page of the demo: back to the Demo Center and one-tap account switching. */
export async function DemoDock() {
  if (!IS_DEMO) return null;
  const [t, locale, profile] = await Promise.all([getTranslations("demo"), getLocale(), getProfile()]);
  const me = DEMO_ACCOUNTS.find((a) => a.email === profile?.email);
  const quick = QUICK.map((k) => DEMO_ACCOUNTS.find((a) => a.key === k)).filter(Boolean) as typeof DEMO_ACCOUNTS;
  return (
    <details id="demo-dock" className="group fixed start-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-40 md:bottom-5">
      <summary className="flex h-12 cursor-pointer list-none items-center gap-2 rounded-full bg-wine px-4 font-bold text-paper shadow-[var(--shadow-float)] [&::-webkit-details-marker]:hidden">
        <span aria-hidden className="size-2.5 rounded-full bg-cream" />{t("dock")}
      </summary>
      <div className="absolute start-0 bottom-14 w-[min(22rem,calc(100vw-1.5rem))] rounded-[20px] bg-paper p-4 text-ink shadow-[var(--shadow-float)] ring-1 ring-line">
        <p className="text-sm text-ink-soft">{me ? t("youNow", { name: me.name[locale as Locale] }) : t("nobody")}</p>
        <Link href="/demo" className="mt-2 flex h-11 items-center justify-center rounded-full bg-ink font-bold text-paper">{t("backToCenter")}</Link>
        <p className="mt-4 text-sm font-bold">{t("quickSwitch")}</p>
        <ul className="mt-1 max-h-[45vh] divide-y divide-line overflow-y-auto">
          {quick.map((a) => (
            <li key={a.key} className="flex items-center gap-2 py-2">
              <span className="min-w-0 flex-1 truncate text-[0.95rem] font-semibold">{a.name[locale as Locale]}</span>
              <SwitchButton account={a.key} current={me?.key === a.key} label={`${t("enterAs")}: ${a.name[locale as Locale]}`} />
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}
