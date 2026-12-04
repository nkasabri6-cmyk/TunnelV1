import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Wordmark } from "@/components/brand/logo";

export async function SiteFooter() {
  const t = await getTranslations("footer");
  const l = await getTranslations("legal");
  return (
    <footer className="border-t border-line bg-cream">
      <div className="mx-auto grid max-w-[1240px] gap-8 px-5 py-12 sm:px-8 md:grid-cols-[1fr_auto] md:items-end">
        <div className="grid gap-3">
          <span className="text-tunnel"><Wordmark className="h-7 w-auto" /></span>
          <p className="font-semibold" lang="en" dir="ltr">{t("tagline")}</p>
        </div>
        <nav aria-label={t("legal")} className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {(["customer_terms", "vendor_agreement", "privacy", "accessibility"] as const).map((k) => (
            <Link key={k} href={`/legal/${k}`} className="text-ink-soft underline-offset-4 hover:text-ink hover:underline">{l(k)}</Link>
          ))}
          <Link href="/help" className="font-semibold text-ink-soft underline-offset-4 hover:text-ink hover:underline">{t("help")}</Link>
          <Link href="/legal" className="font-semibold text-ink-soft underline-offset-4 hover:text-ink hover:underline">{l("allDocs")}</Link>
          <p className="w-full pt-2 text-ink-soft">{t("rights", { year: new Date().getFullYear() })}</p>
        </nav>
      </div>
    </footer>
  );
}
