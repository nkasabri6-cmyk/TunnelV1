import { getFormatter, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { StatusPill } from "@/components/ui/notice";
import { buttonClass } from "@/components/ui/button";
import { TicketReply } from "@/components/social/forms";
import { assignTicketToMe, setTicketStatus } from "@/lib/actions/social";
import { createClient } from "@/lib/supabase/server";
import { FileList } from "@/components/files/file-list";
import { FileUploader } from "@/components/files/file-uploader";
import { SupportForm } from "@/components/social/support-form";
import { escalateTicket, rateTicket } from "@/lib/actions/support";

export type Ticket = { id: string; number: number; org_id: string | null; created_by: string; category: string; subject: string; order_id: string | null;
  status: "open" | "waiting_customer" | "resolved" | "closed"; priority: string; assigned_to: string | null; created_at: string; updated_at: string;
  escalated_at?: string | null; escalation_reason?: string | null; rating?: number | null; rating_comment?: string | null; rated_at?: string | null };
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
  const tp = await getTranslations("supportPlus");
  const m50 = "escalated_at" in ticket;
  const opener = ticket.created_by === me;
  const statusLabel = staff && ticket.status === "waiting_customer" ? t("stStaff_waiting_customer") : t(`st_${ticket.status}`);

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="min-w-0">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-ink pb-5">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink-soft">{t("ticketNo", { number: ticket.number })} · {t(`cat_${ticket.category}`)}</p>
            <h1 className="mt-1 text-3xl font-extrabold sm:text-4xl">{ticket.subject}</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {ticket.escalated_at && <span className="rounded-full bg-bad/10 px-3 py-1 text-sm font-bold text-bad" data-testid="escalated">{tp("escalatedBadge")}</span>}
            <StatusPill status={TICKET_TONE[ticket.status]}>{statusLabel}</StatusPill>
          </div>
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
        <section className="mt-8" aria-labelledby="tk-files" data-testid="ticket-files">
          <h2 id="tk-files" className="text-lg font-extrabold">{tp("files")}</h2>
          <div className="mt-2"><FileList entityType="ticket" entityId={ticket.id} emptyText={tp("noFiles")} /></div>
          {!closed && !staff && ticket.org_id && <div className="mt-3"><FileUploader target={{ orgId: ticket.org_id, entityType: "ticket", entityId: ticket.id }} purposes={["evidence", "general"]} /></div>}
        </section>
        {m50 && opener && !staff && (ticket.status === "resolved" || closed) && (
          <section className="mt-8 rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line" aria-labelledby="tk-rate">
            <h2 id="tk-rate" className="text-lg font-extrabold">{tp("rateTitle")}</h2>
            {ticket.rated_at ? <p className="mt-2" data-testid="ticket-rated">{tp("yourRating", { n: ticket.rating ?? 0 })}{ticket.rating_comment ? ` · ${ticket.rating_comment}` : ""}</p> : (
              <div className="mt-3"><SupportForm action={rateTicket} submit={tp("rateSend")} testId="rate-form" variant="primary">
                <input type="hidden" name="ticket" value={ticket.id} />
                <fieldset className="flex flex-wrap gap-2"><legend className="sr-only">{tp("rateTitle")}</legend>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <label key={n} className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 ring-1 ring-line has-[:checked]:bg-ink has-[:checked]:text-paper">
                      <input type="radio" name="rating" value={n} required className="sr-only" />{n} ★</label>
                  ))}
                </fieldset>
                <textarea name="comment" maxLength={1000} rows={2} aria-label={tp("rateComment")} placeholder={tp("rateComment")} className="rounded-[var(--radius-field)] border border-line bg-paper p-2" />
              </SupportForm></div>
            )}
          </section>
        )}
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
        {ticket.escalated_at && ticket.escalation_reason && <p className="rounded-[var(--radius-panel)] bg-bad/5 p-4 text-sm ring-1 ring-bad/20">{tp("escalatedWhy")}: {ticket.escalation_reason}</p>}
        {m50 && !ticket.escalated_at && !closed && (opener || staff) && (
          <details className="rounded-[var(--radius-panel)] bg-sheet p-4 ring-1 ring-line" data-testid="escalate">
            <summary className="cursor-pointer font-semibold">{tp("escalate")}</summary>
            <p className="mt-2 text-sm text-ink-soft">{tp("escalateHint")}</p>
            <div className="mt-2"><SupportForm action={escalateTicket} submit={tp("escalateSend")}>
              <input type="hidden" name="ticket" value={ticket.id} />
              <textarea name="reason" required minLength={3} maxLength={500} rows={2} aria-label={tp("escalateReason")} placeholder={tp("escalateReason")} className="rounded-[var(--radius-field)] border border-line bg-paper p-2" />
            </SupportForm></div>
          </details>
        )}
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
