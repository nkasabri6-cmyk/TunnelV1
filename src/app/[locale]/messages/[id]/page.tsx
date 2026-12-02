import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { ConversationView } from "@/components/social/conversation";
import { buyerWorkspaces } from "@/lib/data/customer";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { robots: { index: false } };

export default async function CustomerConversation({ params }: { params: Promise<{ locale: Locale; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  await requireProfile(locale, `/messages/${id}`);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const ws = await buyerWorkspaces();
  const supabase = await createClient();
  const { data: parts } = await supabase.from("conversation_orgs").select("org_id").eq("conversation_id", id);
  const mine = ws.find((w) => (parts ?? []).some((p) => p.org_id === w.id));
  if (!mine) notFound();
  return (
    <>
      <SiteHeader />
      <main id="main" className="px-3 pt-4 pb-6 sm:px-8 sm:pt-8">
        <ConversationView ws={mine} id={id} locale={locale} base="/messages" orderHref={(o) => `/orders/${o}`} />
      </main>
    </>
  );
}
