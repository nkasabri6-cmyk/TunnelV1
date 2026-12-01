import { Link } from "@/i18n/navigation";
import { Wordmark } from "@/components/brand/logo";
import { CometArc } from "@/components/brand/comet-arc";
import { LocaleSwitcher } from "@/components/site/locale-switcher";
import { getTranslations } from "next-intl/server";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations("footer");
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-tunnel p-12 text-paper lg:grid lg:content-between">
        <Link href="/" aria-label="TUNNEL"><Wordmark className="h-11 w-auto" /></Link>
        <CometArc className="absolute inset-x-0 top-1/3 h-56 w-full text-paper/25" />
        <p className="display relative max-w-[12ch] text-6xl" lang="en" dir="ltr">{t("tagline")}</p>
      </aside>
      <main id="main" className="grid content-center px-6 py-12 sm:px-12">
        <div className="mb-10 flex items-center justify-between lg:justify-end">
          <Link href="/" aria-label="TUNNEL" className="text-tunnel lg:hidden"><Wordmark className="h-8 w-auto" /></Link>
          <LocaleSwitcher />
        </div>
        <div className="mx-auto w-full max-w-md">{children}</div>
      </main>
    </div>
  );
}
