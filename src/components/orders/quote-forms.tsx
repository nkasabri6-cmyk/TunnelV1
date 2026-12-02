"use client";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { acceptQuote, submitQuote, type OrderState } from "@/lib/actions/orders";
import { TextArea, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { Notice } from "@/components/ui/notice";

export function QuoteForm({ requestId, orgId, defaultValid }: { requestId: string; orgId: string; defaultValid: string }) {
  const t = useTranslations("orders");
  const [state, action] = useActionState<OrderState, FormData>(submitQuote, null);
  if (state?.ok) return <Notice tone="ok">{t("quoteSent")}</Notice>;
  return (
    <form action={action} className="grid gap-4">
      {state?.error && <Notice tone="bad">{t(`err_${state.error}`)}</Notice>}
      <input type="hidden" name="request_id" value={requestId} /><input type="hidden" name="org_id" value={orgId} />
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField name="price" type="number" step="0.01" min="1" label={t("priceBeforeVat")} required dir="ltr" />
        <TextField name="lead" type="number" min="1" max="365" label={t("leadTimeDays")} required dir="ltr" />
        <TextField name="valid_until" type="date" label={t("validUntil")} required defaultValue={defaultValid} />
      </div>
      <TextArea name="deliverables" label={t("deliverables")} required rows={3} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField name="revisions" type="number" min="0" max="50" label={t("revisions")} dir="ltr" />
        <TextField name="usage" label={t("usageRights")} />
      </div>
      <label className="flex items-center gap-2"><input type="checkbox" name="source_files" className="size-5 accent-tunnel" />{t("sourceFiles")}</label>
      <SubmitButton className="justify-self-start">{t("sendQuote")}</SubmitButton>
    </form>
  );
}

export function AcceptQuote({ quoteId, orgSlug, customer = false, options, label }: { quoteId: string; orgSlug: string; customer?: boolean; options?: ("digital" | "pickup" | "shipping")[]; label?: string }) {
  const t = useTranslations("orders");
  const [state, action] = useActionState<OrderState, FormData>(acceptQuote, null);
  return (
    <form action={action} className="grid gap-2">
      {state?.error && <Notice tone="bad">{t(`err_${state.error}`)}</Notice>}
      <input type="hidden" name="quote_id" value={quoteId} /><input type="hidden" name="org_slug" value={orgSlug} />
      {customer && <input type="hidden" name="customer" value="1" />}
      <label className={customer ? "grid gap-1 text-sm font-semibold" : "sr-only"} htmlFor={`f-${quoteId}`}>{t("fulfillment")}</label>
      <select id={`f-${quoteId}`} name="fulfillment" className={customer ? "h-11 rounded-[12px] border border-line bg-paper px-3 text-base" : "h-9 rounded-[var(--radius-field)] border border-line bg-sheet px-2 text-sm"}>
        {(options ?? (["digital", "pickup", "shipping"] as const)).map((f) => <option key={f} value={f}>{t(`ful_${f}`)}</option>)}
      </select>
      <SubmitButton size={customer ? "md" : "sm"} aria-label={label}>{t("acceptQuote")}</SubmitButton>
    </form>
  );
}
