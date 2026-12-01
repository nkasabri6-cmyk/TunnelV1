import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { Wordmark } from "@/components/brand/logo";
import { LocaleSwitcher } from "@/components/site/locale-switcher";
import { SideNav } from "@/components/workspace/side-nav";
import { requireStaff } from "@/lib/session";

export const metadata = { robots: { index: false } };

export default async function AdminLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const locale = (await params).locale as Locale;
  setRequestLocale(locale);
  const profile = await requireStaff(locale);
  const t = await getTranslations("admin");
  const n = await getTranslations("nav");
  const items = [
    { href: "", label: t("overview") },
    { href: "/vendors", label: t("vendors") },
    { href: "/commissions", label: t("commissions") },
    { href: "/flags", label: t("flags") },
    { href: "/access", label: t("access") },
  ];
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[272px_1fr]">
      <aside className="bg-ink text-paper lg:sticky lg:top-0 lg:h-dvh">
        <div className="flex h-full flex-col gap-6 p-5">
          <Link href="/" aria-label="TUNNEL"><Wordmark className="h-8 w-auto" /></Link>
          <p className="text-lg font-extrabold">{t("title")}</p>
          <nav aria-label={t("title")}><SideNav base="/admin" items={items} /></nav>
          <div className="mt-auto grid gap-3 border-t border-paper/15 pt-4 text-sm">
            <span className="truncate text-paper/75" dir="ltr">{profile.email} · {profile.platform_role}</span>
            <div className="flex items-center gap-2">
              <LocaleSwitcher tone="paper" />
              <Link href="/app" className="rounded-full px-3 py-1.5 font-semibold hover:bg-paper/10">{n("workspace")}</Link>
            </div>
          </div>
        </div>
      </aside>
      <main id="main" className="min-w-0 px-5 py-8 sm:px-10 sm:py-12">{children}</main>
    </div>
  );
}
