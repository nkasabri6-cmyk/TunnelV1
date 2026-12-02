import { getFormatter, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { StatusPill } from "@/components/ui/notice";
import { buttonClass } from "@/components/ui/button";
import { TicketReply } from "@/components/social/forms";
import { assignTicketToMe, setTicketStatus } from "@/lib/actions/social";
import { createClient } from "@/lib/supabase/server";

export type Ticket = { id: string; number: number; org_id: string | null; created_by: string; category: string; subject: string; order_id: string | null;
  status: "open" | "waiting_customer" | "resolved" | "closed"; priority: string; assigned_to: string | null; created_at: string; updated_at: string };
type Msg = { id: string; author_id: string; is_staff: boolean; internal: boolean; body: string; created_at: string };

export const TICKET_TONE = { open: "pending", waiting_customer: "needs_info", resolved: "approved", closed: "none" } as const;

/** One support request: messages (internal notes only reach staff through RLS), reply box and status controls. */
export async function TicketThread({ ticket, me, staff, back, orderHref, orgName }: {
  ticket: Ticket; me: string; staff: boolean; back: string; orderHref?: string; orgName?: string;
}) {
  const supabase = await createClient();
  const { data } = await supabase.from("ticket_messages").select("id,author_id,is_staff,internal,body,created_at").eq("ticket_id", ticket.id).order("created_at");
  const msgs = (data ?? []) as Msg[];
  const { data: order } = ticket.order_id ? await supabase.from("orders").select("number").eq("id", ticket.order_id).maybeSingle() : { data: null };
  const t = await getTranslations("social");
  const format = await getFormatter();
  const closed = ticket.status === "closed";
  const statusLabel = staff && ticket.status === "waiting_customer" ? t("stStaff_waiting_customer") : t(`st_${ticket.status}`);

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="min-w-0">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-ink pb-5">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink-soft">{t("ticketNo", { number: ticket.number })} · {t(`cat_${ticket.category}`)}</p>
            <h1 className="mt-1 text-3xl font-extrabold sm:text-4xl">{ticket.subject}</h1>
          </div>
          <StatusPill status={TICKET_TONE[ticket.status]}>{statusLabel}</StatusPill>
        </div>
        <ol className="mt-6 grid gap-4">
          {msgs.map((m) => (
            <li key={m.id} className={`rounded-[var(--radius-panel)] p-4 ring-1 ${m.internal ? "bg-warn/8 ring-warn/30" : m.is_staff ? "bg-tunnel-tint ring-tunnel/20" : "bg-sheet ring-line"}`}>
              <p className="text-sm text-ink-soft">
                <span className="font-semibold text-ink">{m.author_id === me ? t("you") : m.is_staff ? t("staff") : (orgName ?? "—")}</span>
                {m.internal && <span className="ms-2 rounded-full bg-warn/15 px-2 py-0.5 text-xs font-bold text-warn">{t("internal")}</span>}
                {" · "}{format.dateTime(new Date(m.created_at), { dateStyle: "medium", timeStyle: "short" })}
              </p>
              <p className="mt-2 whitespace-pre-line break-words">{m.body}</p>
            </li>
          ))}
        </ol>
        {!closed && <div className="mt-8"><TicketReply ticket={ticket.id} back={back} staff={staff} /></div>}
      </div>

      <aside className="grid content-start gap-4">
        <dl className="grid gap-1 rounded-[var(--radius-panel)] bg-sheet p-5 text-[0.95rem] ring-1 ring-line">
          {orgName && <><dt className="text-ink-soft">{t("fromLabel")}</dt><dd className="font-semibold">{orgName}</dd></>}
          <dt className="mt-2 text-ink-soft">{t("priority")}</dt><dd className="font-semibold">{t(`pr_${ticket.priority}`)}</dd>
          {order && <><dt className="mt-2 text-ink-soft">{t("kind_order")}</dt>
            <dd>{orderHref ? <Link href={orderHref} className="font-semibold text-tunnel hover:underline" dir="ltr">{order.number}</Link> : <span dir="ltr">{order.number}</span>}</dd></>}
          {staff && <><dt className="mt-2 text-ink-soft">{t("handlerLabel")}</dt>
            <dd className="font-semibold">{ticket.assigned_to ? (ticket.assigned_to === me ? t("you") : t("staff")) : t("unassigned")}</dd></>}
        </dl>
        {staff && ticket.assigned_to !== me && (
          <form action={assignTicketToMe}><input type="hidden" name="ticket" value={ticket.id} /><input type="hidden" name="back" value={back} />
            <button className={buttonClass("quiet", "md", "w-full")}>{t("assignMe")}</button></form>
        )}
        {(staff ? (["resolved", "closed", "open"] as const) : ticket.status === "resolved" || closed ? ([] as const) : (["resolved"] as const))
          .filter((s) => s !== ticket.status).map((s) => (
          <form key={s} action={setTicketStatus}>
            <input type="hidden" name="ticket" value={ticket.id} /><input type="hidden" name="status" value={s} /><input type="hidden" name="back" value={back} />
            <button className={buttonClass(s === "open" ? "ghost" : "quiet", "md", "w-full")}>{s === "open" ? t("reopen") : s === "closed" ? t("closeTicket") : t("markResolved")}</button>
          </form>
        ))}
      </aside>
    </div>
  );
}
