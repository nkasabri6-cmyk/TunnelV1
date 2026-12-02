"use client";
import { useActionState, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { contactVendor, leaveReview, openTicket, replyReview, replyTicket, sendMessage, type SocialState } from "@/lib/actions/social";
import { SubmitButton } from "@/components/ui/submit-button";
import { Notice } from "@/components/ui/notice";

const field = "w-full rounded-[var(--radius-field)] border border-line bg-sheet px-3.5 py-2.5 text-base focus:border-tunnel focus:outline-none focus:ring-2 focus:ring-tunnel/25";

function Feedback({ state }: { state: SocialState }) {
  const t = useTranslations("social");
  if (state?.error) return <Notice tone="bad">{t(`err_${state.error}`)}</Notice>;
  if (state?.ok && state.ok !== "sent") return <Notice tone="ok">{t(`ok_${state.ok}`)}</Notice>;
  return null;
}

/** Chat composer: Enter sends, Shift+Enter adds a line; clears after a successful send. */
export function MessageForm({ conv, org, slug }: { conv: string; org: string; slug: string }) {
  const t = useTranslations("social");
  const [state, action] = useActionState<SocialState, FormData>(sendMessage, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state?.ok) ref.current?.reset(); }, [state]);
  return (
    <form ref={ref} action={action} className="grid gap-2">
      <input type="hidden" name="conv" value={conv} /><input type="hidden" name="org" value={org} /><input type="hidden" name="slug" value={slug} />
      <label htmlFor="body" className="sr-only">{t("write")}</label>
      <div className="flex items-end gap-2">
        <textarea id="body" name="body" rows={2} required maxLength={4000} placeholder={t("writePlaceholder")} enterKeyHint="send"
          className={`${field} min-h-12 flex-1 resize-y`}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); ref.current?.requestSubmit(); } }} />
        <SubmitButton className="h-12">{t("send")}</SubmitButton>
      </div>
      {state?.error && <Notice tone="bad">{t(`err_${state.error}`)}</Notice>}
    </form>
  );
}

export function ContactForm({ to, name, workspaces }: { to: string; name: string; workspaces: { id: string; name: string }[] }) {
  const t = useTranslations("social");
  const [state, action] = useActionState<SocialState, FormData>(contactVendor, null);
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="to" value={to} />
      {workspaces.length > 1 ? (
        <label className="grid gap-1.5"><span className="font-semibold">{t("contactFrom")}</span>
          <select name="from" className={field}>{workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select>
        </label>
      ) : <input type="hidden" name="from" value={workspaces[0]?.id} />}
      <label className="grid gap-1.5"><span className="font-semibold">{t("subject")}</span>
        <input name="subject" required maxLength={160} className={field} /></label>
      <label className="grid gap-1.5"><span className="font-semibold">{t("message")}</span>
        <textarea name="body" required rows={4} maxLength={4000} className={field} /></label>
      <Feedback state={state} />
      <div><SubmitButton>{t("send")}</SubmitButton></div>
    </form>
  );
}

export function TicketForm({ org, slug, orders, defaultOrder }: { org: string; slug: string; orders: { id: string; number: string }[]; defaultOrder?: string }) {
  const t = useTranslations("social");
  const [state, action] = useActionState<SocialState, FormData>(openTicket, null);
  const cats = ["order", "payment", "dispute", "account", "vendor", "bug", "other"] as const;
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="org" value={org} /><input type="hidden" name="slug" value={slug} />
      <label className="grid gap-1.5"><span className="font-semibold">{t("category")}</span>
        <select name="category" defaultValue={defaultOrder ? "order" : "other"} className={field}>{cats.map((c) => <option key={c} value={c}>{t(`cat_${c}`)}</option>)}</select></label>
      <label className="grid gap-1.5"><span className="font-semibold">{t("relatedOrder")}</span>
        <select name="order" defaultValue={defaultOrder ?? ""} className={field}>
          <option value="">{t("noOrder")}</option>
          {orders.map((o) => <option key={o.id} value={o.id} dir="ltr">{o.number}</option>)}
        </select></label>
      <label className="grid gap-1.5"><span className="font-semibold">{t("subject")}</span>
        <input name="subject" required minLength={3} maxLength={160} className={field} /></label>
      <label className="grid gap-1.5"><span className="font-semibold">{t("describe")}</span>
        <textarea name="body" required rows={5} maxLength={8000} placeholder={t("describePlaceholder")} className={field} /></label>
      <Feedback state={state} />
      <div><SubmitButton>{t("submitTicket")}</SubmitButton></div>
    </form>
  );
}

export function TicketReply({ ticket, back, staff }: { ticket: string; back: string; staff: boolean }) {
  const t = useTranslations("social");
  const [state, action] = useActionState<SocialState, FormData>(replyTicket, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state?.ok) ref.current?.reset(); }, [state]);
  return (
    <form ref={ref} action={action} className="grid gap-3">
      <input type="hidden" name="ticket" value={ticket} /><input type="hidden" name="back" value={back} />
      <label className="grid gap-1.5"><span className="font-semibold">{t("reply")}</span>
        <textarea name="body" required rows={4} maxLength={8000} className={field} /></label>
      {staff && <label className="flex items-center gap-2.5"><input type="checkbox" name="internal" className="size-5 accent-[var(--color-warn)]" />{t("internalNote")}</label>}
      <Feedback state={state} />
      <div><SubmitButton>{t("sendReply")}</SubmitButton></div>
    </form>
  );
}

/** Five large star buttons (radio group) + optional text. */
export function ReviewForm({ order, back }: { order: string; back: string }) {
  const t = useTranslations("social");
  const [state, action] = useActionState<SocialState, FormData>(leaveReview, null);
  const [rating, setRating] = useState(0);
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="order" value={order} /><input type="hidden" name="back" value={back} />
      <fieldset>
        <legend className="font-semibold">{t("rating")}</legend>
        <div className="mt-2 flex gap-1" dir="ltr">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="cursor-pointer">
              <input type="radio" name="rating" value={n} className="peer sr-only" checked={rating === n} onChange={() => setRating(n)} required />
              <span aria-hidden className={`grid size-11 place-items-center rounded-full text-2xl transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-tunnel ${n <= rating ? "text-tunnel" : "text-line"}`}>★</span>
              <span className="sr-only">{t("stars", { n })}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="grid gap-1.5"><span className="font-semibold">{t("reviewBody")}</span>
        <textarea name="body" rows={3} maxLength={2000} className={field} /></label>
      <Feedback state={state} />
      <div><SubmitButton disabled={!rating}>{t("submitReview")}</SubmitButton></div>
    </form>
  );
}

export function ReviewReplyForm({ review, back }: { review: string; back: string }) {
  const t = useTranslations("social");
  const [state, action] = useActionState<SocialState, FormData>(replyReview, null);
  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="review" value={review} /><input type="hidden" name="back" value={back} />
      <label className="grid gap-1.5"><span className="font-semibold">{t("vendorReply")}</span>
        <textarea name="reply" required rows={3} maxLength={2000} placeholder={t("replyPlaceholder")} className={field} /></label>
      <Feedback state={state} />
      <div><SubmitButton variant="quiet">{t("publishReply")}</SubmitButton></div>
    </form>
  );
}
