import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { Inbox } from "@/components/social/inbox";
import { requireWorkspace } from "@/lib/session";

export default async function MessagesPage({ params }: { params: Promise<{ locale: Locale; org: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws } = await requireWorkspace(locale, org);
  const t = await getTranslations("social");
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="display text-5xl text-tunnel">{t("inbox")}</h1>
      <div className="mt-6 overflow-hidden rounded-[var(--radius-panel)] border border-line bg-sheet">
        <Inbox slug={ws.slug} orgId={ws.id} locale={locale} />
      </div>
    </div>
  );
}
