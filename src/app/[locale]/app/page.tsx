import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link, redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { Wordmark } from "@/components/brand/logo";
import { buttonClass } from "@/components/ui/button";
import { getMyWorkspaces, requireProfile } from "@/lib/session";

/** Single entry point after login: routes each user to the right workspace. */
export default async function WorkspaceRouter({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const profile = await requireProfile(locale, "/app");
  const workspaces = await getMyWorkspaces();
  if (workspaces.length === 0) redirect({ href: "/app/new", locale });
  const last = workspaces.find((w) => w.id === profile.last_org_id);
  if (workspaces.length === 1 || last) redirect({ href: `/app/${(last ?? workspaces[0]).slug}`, locale });

  const t = await getTranslations("workspace");
  const tb = await getTranslations("businessTypes");
  return (
    <main id="main" className="mx-auto grid min-h-dvh max-w-2xl content-center gap-8 px-6 py-16">
      <Link href="/" className="text-tunnel" aria-label="TUNNEL"><Wordmark className="h-9 w-auto" /></Link>
      <h1 className="display text-5xl">{t("chooserTitle")}</h1>
      <ul className="divide-y divide-line border-y border-line">
        {workspaces.map((w) => (
          <li key={w.id}>
            <Link href={`/app/${w.slug}`} className="flex items-baseline justify-between gap-4 py-5 hover:text-tunnel">
              <span className="text-2xl font-extrabold">{w.name}</span>
              <span className="text-sm text-ink-soft">{w.business_types.map((b) => tb(b)).join(", ")}</span>
            </Link>
          </li>
        ))}
      </ul>
      <Link href="/app/new" className={buttonClass("quiet", "md", "justify-self-start")}>{t("new")}</Link>
    </main>
  );
}
