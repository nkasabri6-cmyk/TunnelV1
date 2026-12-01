"use client";
import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { createWorkspace, type FormState } from "@/lib/actions/workspace";
import { BUSINESS_TYPES, slugify } from "@/lib/domain/validation";
import { ChipGroup, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { Notice } from "@/components/ui/notice";

export function NewWorkspaceForm({ next }: { next?: string }) {
  const t = useTranslations("workspace");
  const tb = useTranslations("businessTypes");
  const te = useTranslations("errors");
  const [state, action] = useActionState<FormState, FormData>(createWorkspace, null);
  const [slug, setSlug] = useState("");
  const [touched, setTouched] = useState(false);
  return (
    <form action={action} className="grid gap-6">
      {state?.error && <Notice tone="bad">{te(state.error)}</Notice>}
      {next && <input type="hidden" name="next" value={next} />}
      <TextField name="name" label={t("name")} required minLength={2} maxLength={120} autoComplete="organization"
        onChange={(e) => !touched && setSlug(slugify(e.target.value))} error={state?.fields?.name ? te("validation") : null} />
      <TextField name="slug" label={t("slug")} hint={t("slugHint")} required dir="ltr" pattern="[a-z0-9][a-z0-9\-]{1,46}[a-z0-9]"
        value={slug} onChange={(e) => { setTouched(true); setSlug(e.target.value.toLowerCase()); }}
        error={state?.fields?.slug ? te(state.fields.slug === "validation" ? "slugInvalid" : state.fields.slug) : null} />
      <ChipGroup name="businessTypes" legend={t("typesLabel")} hint={t("typesHint")} defaultValue={["customer"]}
        options={BUSINESS_TYPES.map((b) => ({ value: b, label: tb(b) }))} error={state?.fields?.businessTypes ? te("validation") : null} />
      <SubmitButton className="justify-self-start">{t("createCta")}</SubmitButton>
    </form>
  );
}
