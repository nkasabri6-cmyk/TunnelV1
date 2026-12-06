"use client";
import { useActionState, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { requestOrderInfo, updateOrderBrief, type InfoState } from "@/lib/actions/brief-info";
import { BriefForm, briefErrors, type BriefAnswers, type BriefField } from "./brief-form";

/** Business side: ask the customer for details the brief is missing. */
export function InfoRequestForm({ orderId }: { orderId: string }) {
  const t = useTranslations("briefInfo");
  const [state, run, pending] = useActionState<InfoState, FormData>(requestOrderInfo, null);
  return (
    <details className="mt-4 rounded-[16px] p-4 ring-1 ring-line" data-testid="info-request">
      <summary className="cursor-pointer font-semibold">{t("askTitle")}</summary>
      <form action={run} className="mt-3 grid gap-2">
        <input type="hidden" name="order" value={orderId} />
        <label className="grid gap-1 text-sm font-semibold">{t("askWhat")}
          <textarea name="note" required minLength={3} maxLength={1000} rows={3} className="rounded-[12px] border border-line bg-paper px-3 py-2" /></label>
        <div className="flex flex-wrap items-center gap-2">
          <button disabled={pending} className="h-10 rounded-full bg-ink px-5 font-semibold text-paper disabled:opacity-50">{t("askSend")}</button>
          {state && <span role="status" className={`text-sm font-semibold ${state.error ? "text-bad" : "text-ok"}`}>{state.error ? t(`e_${state.error}`) : t("askSent")}</span>}
        </div>
      </form>
    </details>
  );
}

/** Customer side: complete or correct an order line's brief while the order is being prepared. */
export function BriefEditor({ itemId, fields, initial, open = false }: { itemId: string; fields: BriefField[]; initial: BriefAnswers; open?: boolean }) {
  const t = useTranslations("briefInfo");
  const [brief, setBrief] = useState<BriefAnswers>(initial);
  const [show, setShow] = useState(false);
  const [res, setRes] = useState<InfoState>(null);
  const [pending, start] = useTransition();
  const errs = briefErrors(fields, brief);
  return (
    <details className="mt-3 rounded-[16px] p-4 ring-1 ring-line" open={open} data-testid="brief-editor">
      <summary className="cursor-pointer font-semibold">{t("editTitle")}</summary>
      <div className="mt-4"><BriefForm fields={fields} value={brief} onChange={setBrief} errors={show ? errs : []} /></div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button type="button" disabled={pending} onClick={() => { setShow(true); if (errs.length) { setRes({ error: "incomplete" }); return; } start(async () => setRes(await updateOrderBrief(itemId, brief))); }}
          className="h-10 rounded-full bg-ink px-5 font-semibold text-paper disabled:opacity-50">{t("editSave")}</button>
        {res && <span role="status" className={`text-sm font-semibold ${res.error ? "text-bad" : "text-ok"}`}>{res.error ? t(`e_${res.error}`) : t("editSaved")}</span>}
      </div>
    </details>
  );
}
