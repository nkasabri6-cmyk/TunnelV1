import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { OutdoorTabs } from "@/components/outdoor/vendor-tabs";
import { ImportWizard } from "@/components/outdoor/import-wizard";
import { hasOutdoor } from "@/lib/data/features";
import { getSiteTypes } from "@/lib/data/outdoor";
import { requireWorkspace } from "@/lib/session";

export default async function ImportPage({ params }: { params: Promise<{ locale: Locale; org: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  if (!can("catalog.manage") || !(await hasOutdoor())) notFound();
  const t = await getTranslations("outdoorBiz");
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="mb-4 text-[clamp(1.8rem,4vw,2.4rem)] font-extrabold tracking-[-0.01em]">{t("tabImport")}</h1>
      <OutdoorTabs slug={ws.slug} active="/import" manage />
      <ImportWizard orgId={ws.id} typeKeys={(await getSiteTypes()).map((x) => x.key)} />
    </div>
  );
}
