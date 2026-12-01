import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { Wordmark } from "@/components/brand/logo";
import { NewWorkspaceForm } from "@/components/workspace/new-workspace-form";
import { getMyWorkspaces, requireProfile } from "@/lib/session";

export default async function NewWorkspace({ params, searchParams }: { params: Promise<{ locale: Locale }>; searchParams: Promise<{ next?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireProfile(locale, "/app/new");
  const { next } = await searchParams;
  const t = await getTranslations("workspace");
  const hasAny = (await getMyWorkspaces()).length > 0;
  return (
    <main id="main" className="mx-auto max-w-2xl px-6 py-14">
      <Link href={hasAny ? "/app" : "/"} className="text-tunnel" aria-label="TUNNEL"><Wordmark className="h-9 w-auto" /></Link>
      {!hasAny && (
        <div className="mt-12">
          <p className="text-2xl font-extrabold">{t("noneTitle")}</p>
          <p className="mt-2 max-w-[55ch] text-ink-soft">{t("noneBody")}</p>
        </div>
      )}
      <h1 className="display mt-10 text-5xl text-tunnel">{t("newTitle")}</h1>
      <p className="mb-8 mt-2 text-ink-soft">{t("newSub")}</p>
      <NewWorkspaceForm next={next === "sell" ? "sell" : undefined} />
    </main>
  );
}
