import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { buttonClass } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/notice";
import { TICKET_TONE, type Ticket } from "@/components/social/ticket-thread";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export default async function SupportPage({ params }: { params: Promise<{ locale: Locale; org: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws } = await requireWorkspace(locale, org);
  const supabase = await createClient();
  const { data } = await supabase.from("support_tickets").select("*").eq("org_id", ws.id).order("updated_at", { ascending: false }).limit(200);
  const rows = (data ?? []) as Ticket[];
  const t = await getTranslations("social");
  const format = await getFormatter();
  return (
    <div className="mx-auto max-w-4xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="display text-5xl text-tunnel">{t("support")}</h1>
          <p className="mt-2 max-w-[60ch] text-ink-soft">{t("supportIntro")}</p>
        </div>
        <Link href={`/app/${ws.slug}/support/new`} className={buttonClass("primary")}>{t("newTicket")}</Link>
      </div>
      {rows.length === 0 ? <p className="mt-8 text-ink-soft">{t("noTickets")}</p> : (
        <ul className="mt-8 divide-y divide-line border-y border-line">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/app/${ws.slug}/support/${r.id}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-4 hover:text-tunnel">
                <span className="min-w-0 truncate font-semibold">{r.subject}</span>
                <span className="justify-self-end"><StatusPill status={TICKET_TONE[r.status]}>{t(`st_${r.status}`)}</StatusPill></span>
                <span className="text-sm text-ink-soft">{t("ticketNo", { number: r.number })} · {t(`cat_${r.category}`)} · {format.relativeTime(new Date(r.updated_at))}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
