import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { TicketForm } from "@/components/social/forms";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export default async function NewTicketPage({ params, searchParams }: { params: Promise<{ locale: Locale; org: string }>; searchParams: Promise<{ order?: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws } = await requireWorkspace(locale, org);
  const supabase = await createClient();
  const { data } = await supabase.from("orders").select("id,number").or(`buyer_org_id.eq.${ws.id},vendor_org_id.eq.${ws.id}`).order("created_at", { ascending: false }).limit(50);
  const orders = (data ?? []) as { id: string; number: string }[];
  const wanted = (await searchParams).order;
  const t = await getTranslations("social");
  return (
    <div className="mx-auto max-w-2xl">
      <Link href={`/app/${ws.slug}/support`} className="text-sm font-semibold text-tunnel hover:underline">← {t("support")}</Link>
      <h1 className="mt-4 display text-4xl text-tunnel sm:text-5xl">{t("newTicket")}</h1>
      <p className="mt-2 text-ink-soft">{t("supportIntro")}</p>
      <div className="mt-8"><TicketForm org={ws.id} slug={ws.slug} orders={orders} defaultOrder={orders.some((o) => o.id === wanted) ? wanted : undefined} /></div>
    </div>
  );
}
