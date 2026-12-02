"use client";
import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { addOrderNote, transitionOrder, type OrderState } from "@/lib/actions/orders";
import { needsNote, type OrderStatus } from "@/lib/domain/order-flow";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { SubmitButton } from "@/components/ui/submit-button";

export function OrderActions({ orderId, moves, outdoor = false }: { orderId: string; moves: OrderStatus[]; outdoor?: boolean }) {
  const t = useTranslations("orders");
  const [state, action] = useActionState<OrderState, FormData>(transitionOrder, null);
  const [noteState, noteAction] = useActionState<OrderState, FormData>(addOrderNote, null);
  const [pendingTo, setPendingTo] = useState<OrderStatus | null>(null);
  const label = (to: OrderStatus) => (outdoor && t.has(`out_to_${to}`) ? t(`out_to_${to}`) : t(`to_${to}`));
  return (
    <div className="grid gap-4">
      {state?.error && <Notice tone="bad">{t(`err_${state.error}`)}</Notice>}
      {moves.length > 0 && (
        <form action={action} className="grid gap-3">
          <input type="hidden" name="id" value={orderId} />
          {pendingTo && needsNote(pendingTo) && (
            <label className="grid gap-1.5"><span className="font-semibold">{t("reason")}</span>
              <textarea name="note" required rows={2} maxLength={2000} className="rounded-[var(--radius-field)] border border-line bg-sheet p-3" /></label>
          )}
          <div className="flex flex-wrap gap-2">
            {moves.map((to) =>
              needsNote(to) && pendingTo !== to ? (
                <Button key={to} type="button" variant="danger" onClick={() => setPendingTo(to)}>{label(to)}</Button>
              ) : (
                <SubmitButton key={to} name="to" value={to} variant={needsNote(to) ? "danger" : "primary"}>{label(to)}</SubmitButton>
              ),
            )}
          </div>
        </form>
      )}
      <form action={noteAction} className="grid gap-2">
        <input type="hidden" name="id" value={orderId} />
        <label className="grid gap-1.5"><span className="font-semibold">{t("addNote")}</span>
          <textarea name="note" required rows={2} maxLength={2000} className="rounded-[var(--radius-field)] border border-line bg-sheet p-3" /></label>
        {noteState?.error && <Notice tone="bad">{t(`err_${noteState.error}`)}</Notice>}
        <SubmitButton variant="quiet" size="sm" className="justify-self-start">{t("send")}</SubmitButton>
      </form>
    </div>
  );
}
