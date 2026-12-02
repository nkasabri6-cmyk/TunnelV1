import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { Wordmark } from "@/components/brand/logo";
import { LocaleSwitcher } from "@/components/site/locale-switcher";
import { SideNav } from "@/components/workspace/side-nav";
import { WORKSPACE_MODULES, canOpen, type ModuleGroup } from "@/lib/domain/modules";
import { getMyWorkspaces, isStaff, requireWorkspace } from "@/lib/session";
import { signOut } from "@/lib/actions/auth";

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
  const open = WORKSPACE_MODULES.filter((m) => canOpen(m, can));
  const groups = (["work", "business", "market", "admin"] as ModuleGroup[])
    .map((g) => ({ label: tm(`group_${g}`), items: open.filter((m) => m.group === g).map((m) => ({ href: m.href, label: tm(m.key) })) }))
    .filter((g) => g.items.length);
  const roleLabel = tr.has(ws.role_key) ? tr(ws.role_key) : ws.role_key;

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[272px_1fr] print:block">
      <aside className="bg-tunnel text-paper print:hidden">
        <div className="flex flex-col gap-6 p-5 lg:sticky lg:top-0 lg:h-dvh lg:overflow-y-auto">
          <Link href="/" aria-label="TUNNEL" className="text-paper"><Wordmark className="h-8 w-auto" /></Link>

          <details className="group rounded-[14px] bg-paper/10">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3">
              <span className="grid">
                <span className="truncate text-lg font-extrabold">{ws.name}</span>
                <span className="text-sm text-paper/70">{t("role", { role: roleLabel })}</span>
              </span>
              <span aria-hidden className="transition-transform group-open:rotate-180">▾</span>
              <span className="sr-only">{t("switch")}</span>
            </summary>
            <ul className="grid gap-0.5 border-t border-paper/15 p-2">
              {all.filter((w) => w.id !== ws.id).map((w) => (
                <li key={w.id}><Link href={`/app/${w.slug}`} className="block rounded-[10px] px-3 py-2 hover:bg-paper/10">{w.name}</Link></li>
              ))}
              <li><Link href="/app/new" className="block rounded-[10px] px-3 py-2 font-semibold hover:bg-paper/10">+ {t("new")}</Link></li>
            </ul>
          </details>

          <nav aria-label={ws.name}><SideNav base={`/app/${ws.slug}`} groups={groups} /></nav>

          <div className="mt-auto grid gap-3 border-t border-paper/15 pt-4 text-sm">
            <span className="truncate text-paper/75" dir="ltr">{profile.email}</span>
            <div className="flex flex-wrap items-center gap-2">
              <LocaleSwitcher tone="paper" />
              {isStaff(profile) && <Link href="/admin" className="rounded-full px-3 py-1.5 font-semibold hover:bg-paper/10">{tn("admin")}</Link>}
              <form action={signOut}><button className="rounded-full px-3 py-1.5 font-semibold hover:bg-paper/10">{tn("logout")}</button></form>
            </div>
          </div>
        </div>
      </aside>
      <main id="main" className="min-w-0 px-5 py-8 sm:px-10 sm:py-12 print:p-0">{children}</main>
    </div>
  );
}
