import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { SettingsForm } from "@/components/workspace/settings-form";
import { requireWorkspace } from "@/lib/session";

export default async function SettingsPage({ params }: { params: Promise<{ locale: Locale; org: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  if (!can("org.manage")) notFound();
  const t = await getTranslations("settings");
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="display mb-10 text-5xl text-tunnel">{t("title")}</h1>
      <SettingsForm ws={ws} />
    </div>
  );
}
