import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { TicketThread, type Ticket } from "@/components/social/ticket-thread";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export default async function TicketPage({ params }: { params: Promise<{ locale: Locale; org: string; id: string }> }) {
  const { locale, org, id } = await params;
  setRequestLocale(locale);
  const { profile, ws } = await requireWorkspace(locale, org);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const supabase = await createClient();
  const { data } = await supabase.from("support_tickets").select("*").eq("id", id).eq("org_id", ws.id).maybeSingle();
  if (!data) notFound();
  const ticket = data as Ticket;
  const t = await getTranslations("social");
  return (
    <div className="mx-auto max-w-5xl">
      <Link href={`/app/${ws.slug}/support`} className="text-sm font-semibold text-tunnel hover:underline">← {t("support")}</Link>
      <div className="mt-4">
        <TicketThread ticket={ticket} me={profile.id} staff={false} back={`/app/${ws.slug}/support/${id}`}
          orderHref={ticket.order_id ? `/app/${ws.slug}/orders/${ticket.order_id}` : undefined} orgName={ws.name} />
      </div>
    </div>
  );
}
