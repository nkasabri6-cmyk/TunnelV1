import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { TicketThread, type Ticket } from "@/components/social/ticket-thread";
import { getProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export default async function AdminTicket({ params }: { params: Promise<{ locale: Locale; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const me = await getProfile();
  const supabase = await createClient();
  const { data } = await supabase.from("support_tickets").select("*").eq("id", id).maybeSingle();
  if (!data || !me) notFound();
  const ticket = data as Ticket;
  const { data: names } = ticket.org_id ? await supabase.rpc("org_display_names", { p_ids: [ticket.org_id] }) : { data: [] };
  const orgName = ((names ?? []) as { name: string }[])[0]?.name;
  const t = await getTranslations("social");
  const staff = ["super_admin", "admin", "support"].includes(me.platform_role);
  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/admin/support" className="text-sm font-semibold text-tunnel hover:underline">← {t("allTickets")}</Link>
      <div className="mt-4"><TicketThread ticket={ticket} me={me.id} staff={staff} back={`/admin/support/${id}`} orgName={orgName} /></div>
    </div>
  );
}
