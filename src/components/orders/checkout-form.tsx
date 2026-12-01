"use client";
import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { placeOrder, type OrderState } from "@/lib/actions/orders";
import { SelectField, TextArea, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { Notice } from "@/components/ui/notice";

export function CheckoutForm({ itemIds, workspaces, fulfillments }: {
  itemIds: string[]; workspaces: { id: string; slug: string; name: string }[]; fulfillments: ("pickup" | "shipping" | "digital")[];
}) {
  const t = useTranslations("orders");
  const [state, action] = useActionState<OrderState, FormData>(placeOrder, null);
  const [ws, setWs] = useState(workspaces[0]);
  const [ful, setFul] = useState(fulfillments[0]);
  return (
    <form action={action} className="grid gap-5">
      {state?.error && <Notice tone="bad">{t(`err_${state.error}`)}{state.detail ? ` — ${state.detail}` : ""}</Notice>}
      {itemIds.map((id) => <input key={id} type="hidden" name="items" value={id} />)}
      <input type="hidden" name="org_slug" value={ws.slug} />
      <SelectField name="org_id" label={t("buyingAs")} value={ws.id} onChange={(e) => setWs(workspaces.find((w) => w.id === e.target.value)!)}>
        {workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
      </SelectField>
      <fieldset className="grid gap-2">
        <legend className="mb-1 font-semibold">{t("fulfillment")}</legend>
        <div className="flex flex-wrap gap-4">
          {fulfillments.map((f) => (
            <label key={f} className="flex items-center gap-2">
              <input type="radio" name="fulfillment" value={f} checked={ful === f} onChange={() => setFul(f)} className="size-5 accent-tunnel" />{t(`ful_${f}`)}
            </label>
          ))}
        </div>
      </fieldset>
      {ful === "shipping" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField name="city" label={t("city")} required autoComplete="address-level2" />
          <TextField name="street" label={t("street")} required autoComplete="street-address" />
          <TextField name="zip" label={t("zip")} inputMode="numeric" dir="ltr" autoComplete="postal-code" />
          <TextField name="phone" label={t("phone")} type="tel" dir="ltr" required autoComplete="tel" />
        </div>
      )}
      <TextArea name="note" label={t("noteToVendor")} rows={3} maxLength={2000} />
      <Notice tone="info">{t("noPaymentYet")}</Notice>
      <SubmitButton className="justify-self-start">{t("placeOrder")}</SubmitButton>
    </form>
  );
}
