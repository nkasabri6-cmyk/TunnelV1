"use client";
import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { addCommissionRule, type AdminState } from "@/lib/actions/admin";
import { SelectField, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { Notice } from "@/components/ui/notice";

export function CommissionForm({ categories, today }: { categories: { id: string; label: string }[]; today: string }) {
  const t = useTranslations("admin");
  const te = useTranslations("errors");
  const [state, action] = useActionState<AdminState, FormData>(addCommissionRule, null);
  const [scope, setScope] = useState("category");
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-3">
      {state?.error && <div className="sm:col-span-3"><Notice tone="bad">{te(state.error)}</Notice></div>}
      <SelectField name="scope" label={t("scope")} value={scope} onChange={(e) => setScope(e.target.value)}>
        {(["global", "category", "vendor"] as const).map((s) => <option key={s} value={s}>{t(`scope_${s}`)}</option>)}
      </SelectField>
      {scope === "category" && (
        <SelectField name="category_id" label={t("category")} required>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </SelectField>
      )}
      {scope === "vendor" && <TextField name="vendor_slug" label={t("vendor")} dir="ltr" required />}
      <TextField name="rate" type="number" step="0.1" min="0" max="50" label={t("rate")} required defaultValue="10" dir="ltr" />
      <TextField name="starts_at" type="date" label={t("from")} required defaultValue={today} />
      <TextField name="ends_at" type="date" label={t("until")} />
      <TextField name="note" label={t("ruleNote")} maxLength={200} />
      <SubmitButton className="self-end justify-self-start">{t("addRule")}</SubmitButton>
    </form>
  );
}
