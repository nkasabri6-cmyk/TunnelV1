import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { Wordmark } from "@/components/brand/logo";
import { LocaleSwitcher } from "@/components/site/locale-switcher";
import { SideNav } from "@/components/workspace/side-nav";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";
import { WORKSPACE_MODULES, canOpen, type ModuleGroup } from "@/lib/domain/modules";
import { getMyWorkspaces, isStaff, requireWorkspace } from "@/lib/session";
import { signOut } from "@/lib/actions/auth";
import { hasAiConnections, hasCampaigns, hasOperations, hasBrandCenter, hasTeamChat, hasSocialCenter, hasOutdoor, hasPromotions, hasStoreManager, hasOpsSuite } from "@/lib/data/features";

export default async function WorkspaceLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string; org: string }> }) {
  const { org } = await params;
  const locale = (await params).locale as Locale;
  setRequestLocale(locale);
  const { profile, ws, can } = await requireWorkspace(locale, org);
  const all = await getMyWorkspaces();
  const t = await getTranslations("workspace");
  const tm = await getTranslations("modules");
  const tr = await getTranslations("roles");
  const tn = await getTranslations("nav");
  const promos = await hasPromotions();
  const outdoor = ws.business_types.includes("outdoor_media") && (await hasOutdoor());
  const store = ws.vendor_status !== "none" && (await hasStoreManager());
  const purchasing = await hasCampaigns();
  const integrations = await hasAiConnections();
  const socialCenter = await hasSocialCenter();
  const operations = await hasOperations();
  const brandCenter = await hasBrandCenter();
  const teamChat = await hasTeamChat();
  const opsSuite = await hasOpsSuite();
  const open = WORKSPACE_MODULES.filter((m) => canOpen(m, can, ws.business_types) && ((m.key !== "operations" && m.key !== "mediaKit") || operations) && (m.key !== "promotions" || promos) && (m.key !== "outdoor" || outdoor) && (m.key !== "store" || store) && (m.key !== "purchasing" || purchasing) && (m.key !== "integrations" || integrations) && (m.key !== "social" || socialCenter) && (m.key !== "brand" || brandCenter) && (m.key !== "teamChat" || teamChat) && (!["approvals", "automations", "rights"].includes(m.key) || opsSuite));
  const groups = (["work", "business", "market", "admin"] as ModuleGroup[])
    .map((g) => ({ label: tm(`group_${g}`), items: open.filter((m) => m.group === g).map((m) => ({ href: m.href, label: tm(m.key), icon: m.key })) }))
    .filter((g) => g.items.length);
  const roleLabel = tr.has(ws.role_key) ? tr(ws.role_key) : ws.role_key;

  return (
    <WorkspaceShell brand={<Link href="/" aria-label="TUNNEL" className="text-tunnel"><Wordmark className="h-8 w-auto" /></Link>}
      title={ws.name} subtitle={t("role", { role: roleLabel })} menuLabel={tn("menu")} closeLabel={tn("closeMenu")}
      nav={
        <>
          <span className="hidden px-1 lg:block"><Link href="/" aria-label="TUNNEL" className="text-tunnel"><Wordmark className="h-7 w-auto" /></Link></span>

          <details className="group rounded-[16px] bg-canvas ring-1 ring-line">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3">
              <span className="flex min-w-0 items-center gap-3">
                <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-tunnel text-lg font-black text-paper">{ws.name.trim().charAt(0)}</span>
                <span className="grid min-w-0">
                  <span className="truncate font-extrabold">{ws.name}</span>
                  <span className="truncate text-sm text-ink-soft">{t("role", { role: roleLabel })}</span>
                </span>
              </span>
              <span aria-hidden className="transition-transform group-open:rotate-180">▾</span>
              <span className="sr-only">{t("switch")}</span>
            </summary>
            <ul className="grid gap-0.5 border-t border-line p-2">
              {all.filter((w) => w.id !== ws.id).map((w) => (
                <li key={w.id}><Link href={`/app/${w.slug}`} className="block rounded-[10px] px-3 py-2 hover:bg-paper">{w.name}</Link></li>
              ))}
              <li><Link href="/app/new" className="block rounded-[10px] px-3 py-2 font-semibold text-tunnel hover:bg-paper">+ {t("new")}</Link></li>
            </ul>
          </details>

          <nav aria-label={ws.name}><SideNav base={`/app/${ws.slug}`} groups={groups} /></nav>

          <div className="mt-auto grid gap-3 border-t border-line pt-4 text-sm">
            <span className="truncate text-ink-soft" dir="ltr">{profile.email}</span>
            <div className="flex flex-wrap items-center gap-2">
              <LocaleSwitcher />
              {isStaff(profile) && <Link href="/admin" className="rounded-full px-3 py-1.5 font-semibold hover:bg-canvas">{tn("admin")}</Link>}
              <form action={signOut}><button className="rounded-full px-3 py-1.5 font-semibold hover:bg-canvas">{tn("logout")}</button></form>
            </div>
          </div>
        </>
      }>
      {children}
    </WorkspaceShell>
  );
}
