"use client";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { updateWorkspace, type FormState } from "@/lib/actions/workspace";
import { BUSINESS_TYPES } from "@/lib/domain/validation";
import { ChipGroup, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { Notice } from "@/components/ui/notice";

export function SettingsForm({ ws }: { ws: { id: string; name: string; slug: string; business_types: string[] } }) {
  const t = useTranslations("settings");
  const tw = useTranslations("workspace");
  const tb = useTranslations("businessTypes");
  const te = useTranslations("errors");
  const [state, action] = useActionState<FormState, FormData>(updateWorkspace, null);
  return (
    <form action={action} className="grid gap-6">
      {state?.error && <Notice tone="bad">{te(state.error)}</Notice>}
      {state?.ok && <Notice tone="ok">{t("saved")}</Notice>}
      <input type="hidden" name="org_id" value={ws.id} />
      <TextField name="name" label={tw("name")} defaultValue={ws.name} required minLength={2} maxLength={120} />
      <TextField name="slug" label={tw("slug")} hint={t("slugLocked")} defaultValue={ws.slug} readOnly disabled dir="ltr" />
      <ChipGroup name="businessTypes" legend={tw("typesLabel")} hint={tw("typesHint")} defaultValue={ws.business_types}
        options={BUSINESS_TYPES.map((b) => ({ value: b, label: tb(b) }))} />
      <SubmitButton className="justify-self-start">{t("save")}</SubmitButton>
    </form>
  );
}
