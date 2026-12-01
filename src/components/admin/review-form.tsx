"use client";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { reviewVendor, type AdminState } from "@/lib/actions/admin";
import { SelectField, TextArea } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { Notice } from "@/components/ui/notice";

export function ReviewForm({ appId }: { appId: string }) {
  const t = useTranslations("admin");
  const te = useTranslations("errors");
  const [state, action] = useActionState<AdminState, FormData>(reviewVendor, null);
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="app_id" value={appId} />
      {state?.error && <Notice tone="bad">{te(state.error)}</Notice>}
      <SelectField name={`decision`} id={`decision-${appId}`} label={t("decision")} defaultValue="approved">
        <option value="approved">{t("approve")}</option>
        <option value="needs_info">{t("needsInfo")}</option>
        <option value="rejected">{t("reject")}</option>
      </SelectField>
      <TextArea name="note" id={`note-${appId}`} label={t("note")} hint={t("noteHint")} rows={3} maxLength={1000} />
      <SubmitButton className="justify-self-start">{t("save")}</SubmitButton>
    </form>
  );
}
