import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { Wordmark } from "@/components/brand/logo";
import { LocaleSwitcher } from "@/components/site/locale-switcher";
import { SideNav } from "@/components/workspace/side-nav";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";
import { requireStaff } from "@/lib/session";
import { hasSiteContent } from "@/lib/site-content";
import { hasAiConnections, hasApplications, hasEmailCenter, hasOutdoor, hasDisputes, hasPayments, hasStoreComplete, hasSuperAdmin, hasTrust } from "@/lib/data/features";

export const metadata = { robots: { index: false } };

export default async function AdminLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const locale = (await params).locale as Locale;
  setRequestLocale(locale);
  const profile = await requireStaff(locale);
  const t = await getTranslations("admin");
  const n = await getTranslations("nav");
  const ts = await getTranslations("social");
  const tr = await getTranslations("revenue");
  const ta = await getTranslations("applications");
  const tor = await getTranslations("adminOutdoor");
  const tem = await getTranslations("emailCenter");
  const items = [
    { href: "", label: t("overview"), icon: "overview" },
    ...(["super_admin", "admin", "support"].includes(profile.platform_role) && (await hasApplications()) ? [{ href: "/applications", label: ta("title"), icon: "requests" }] : []),
    ...((await hasSuperAdmin()) && ["super_admin", "admin", "support"].includes(profile.platform_role) ? [{ href: "/users", label: (await getTranslations("sadmin"))("usersNav"), icon: "vendors" }] : []),
    ...((await hasSuperAdmin()) && ["super_admin", "admin", "support", "finance"].includes(profile.platform_role) ? [{ href: "/businesses", label: (await getTranslations("sadmin"))("businessesNav"), icon: "store" }, { href: "/orders", label: (await getTranslations("sadmin"))("ordersNav"), icon: "requests" }] : []),
    { href: "/vendors", label: t("vendors"), icon: "vendors" },
    ...((await hasStoreComplete()) ? [{ href: "/stores", label: (await getTranslations("storeAdmin"))("storesTitle"), icon: "store" }] : []),
    { href: "/support", label: ts("allTickets"), icon: "support" },
    { href: "/reviews", label: ts("moderation"), icon: "reviews" },
    ...(["super_admin", "admin", "support", "moderator"].includes(profile.platform_role) && (await hasTrust()) ? [{ href: "/reports", label: (await getTranslations("trust"))("adminNav"), icon: "support" }] : []),
    ...(["super_admin", "admin", "finance"].includes(profile.platform_role) ? [{ href: "/revenue", label: tr("nav"), icon: "revenue" }] : []),
    ...((await hasOutdoor()) ? [{ href: "/outdoor", label: tor("nav"), icon: "outdoor" }] : []),
    ...(["super_admin", "admin", "finance"].includes(profile.platform_role) && (await hasPayments()) ? [{ href: "/payouts", label: (await getTranslations("pay"))("payouts"), icon: "revenue" }] : []),
    ...(["super_admin", "admin", "finance"].includes(profile.platform_role) && (await hasDisputes()) ? [{ href: "/disputes", label: (await getTranslations("pay"))("adminDisputes"), icon: "support" }] : []),
    ...(["super_admin", "admin", "support"].includes(profile.platform_role) && (await hasEmailCenter()) ? [{ href: "/email", label: tem("nav"), icon: "email" }] : []),
    ...((await hasAiConnections()) ? [{ href: "/integrations", label: (await getTranslations("integrations"))("adminTitle"), icon: "flags" }] : []),
    ...(["super_admin", "admin"].includes(profile.platform_role) && (await hasSiteContent()) ? [{ href: "/content", label: (await getTranslations("siteContent"))("adminNav"), icon: "promotions" }] : []),
    { href: "/commissions", label: t("commissions"), icon: "commissions" },
    { href: "/flags", label: t("flags"), icon: "flags" },
    { href: "/access", label: t("access"), icon: "access" },
    ...((await hasSuperAdmin()) && ["super_admin", "admin"].includes(profile.platform_role) ? [
      { href: "/categories", label: (await getTranslations("sadmin"))("categoriesNav"), icon: "flags" },
      { href: "/terms", label: (await getTranslations("sadmin"))("termsNav"), icon: "access" },
      { href: "/audit", label: (await getTranslations("sadmin"))("auditNav"), icon: "access" }] : []),
  ];
  return (
    <WorkspaceShell tone="ink" brand={<Link href="/" aria-label="TUNNEL" className="text-paper"><Wordmark className="h-8 w-auto" tone="dark" /></Link>}
      title={t("title")} subtitle={profile.platform_role} menuLabel={n("menu")} closeLabel={n("closeMenu")}
      nav={
        <>
          <span className="hidden lg:block"><Link href="/" aria-label="TUNNEL"><Wordmark className="h-8 w-auto" /></Link></span>
          <p className="text-lg font-extrabold">{t("title")}</p>
          <nav aria-label={t("title")}><SideNav base="/admin" items={items} tone="ink" /></nav>
          <div className="mt-auto grid gap-3 border-t border-paper/15 pt-4 text-sm">
            <span className="truncate text-paper/75" dir="ltr">{profile.email} · {profile.platform_role}</span>
            <div className="flex items-center gap-2">
              <LocaleSwitcher tone="paper" />
              <Link href="/app" className="rounded-full px-3 py-1.5 font-semibold hover:bg-paper/10">{n("workspace")}</Link>
            </div>
          </div>
        </>
      }>
      {children}
    </WorkspaceShell>
  );
}
