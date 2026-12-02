import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { IS_DEMO } from "@/lib/demo/config";
import { DEMO_ACCOUNTS } from "@/lib/demo/accounts";
import { getProfile } from "@/lib/session";

/** Thin strip on every demo page: makes it impossible to mistake the demo for the live site. Renders nothing in production. */
export async function DemoBanner() {
  if (!IS_DEMO) return null;
  const [t, locale, profile] = await Promise.all([getTranslations("demo"), getLocale(), getProfile()]);
  const me = DEMO_ACCOUNTS.find((a) => a.email === profile?.email);
  return (
    <div className="bg-[repeating-linear-gradient(135deg,#8a5a00_0_12px,#7a4f00_12px_24px)] px-[max(1.25rem,env(safe-area-inset-left))] pt-[env(safe-area-inset-top)] text-paper">
      <div className="mx-auto flex max-w-[1240px] flex-wrap items-center gap-x-4 gap-y-1 py-2 text-sm">
        <p className="font-semibold">
          <span className="sm:hidden">{t("bannerShort")}</span>
          <span className="hidden sm:inline">{t("banner")}</span>
        </p>
        {me && <p className="text-paper/90">{t("bannerAs", { name: me.name[locale as Locale] })}</p>}
        <Link href="/demo" className="ms-auto font-bold underline underline-offset-4">{t("bannerSwitch")}</Link>
      </div>
    </div>
  );
}
