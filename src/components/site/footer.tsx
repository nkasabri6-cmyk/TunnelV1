import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Mark } from "@/components/brand/logo";

export async function SiteFooter() {
  const t = await getTranslations("footer");
  const l = await getTranslations("legal");
  return (
    <footer className="bg-tunnel text-paper">
      <div className="mx-auto grid max-w-[1240px] gap-10 px-5 py-14 sm:px-8 md:grid-cols-[1fr_auto]">
        <div className="flex items-end gap-5">
          <Mark className="h-20 w-auto" />
          <p className="text-lg font-semibold" lang="en" dir="ltr">{t("tagline")}</p>
        </div>
        <nav aria-label={t("legal")} className="grid content-end gap-2 text-sm">
          {(["customer_terms", "vendor_agreement", "privacy", "commissions"] as const).map((k) => (
            <Link key={k} href={`/legal/${k}`} className="underline-offset-4 hover:underline">{l(k)}</Link>
          ))}
          <p className="pt-3 text-paper/70">{t("rights", { year: new Date().getFullYear() })}</p>
        </nav>
      </div>
    </footer>
  );
}
