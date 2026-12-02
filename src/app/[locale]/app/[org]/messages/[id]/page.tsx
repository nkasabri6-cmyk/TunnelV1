import { setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { ConversationView } from "@/components/social/conversation";
import { requireWorkspace } from "@/lib/session";

export default async function ConversationPage({ params }: { params: Promise<{ locale: Locale; org: string; id: string }> }) {
  const { locale, org, id } = await params;
  setRequestLocale(locale);
  const { ws } = await requireWorkspace(locale, org);
  return <ConversationView ws={ws} id={id} locale={locale} base={`/app/${ws.slug}/messages`} />;
}
