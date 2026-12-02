"use client";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { acceptBusinessInvite, type AppAdminState } from "@/lib/actions/applications";
import { TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { Notice } from "@/components/ui/notice";

export function JoinForm({ token, suggested }: { token: string; suggested: string }) {
  const t = useTranslations("apply");
  const te = useTranslations("errors");
  const [state, action] = useActionState<AppAdminState, FormData>(acceptBusinessInvite, null);
  return (
    <form action={action} className="grid gap-4">
      {state?.error && <Notice tone="bad">{te(state.error)}</Notice>}
      <input type="hidden" name="token" value={token} />
      <TextField name="slug" label={t("storeAddress")} hint={t("storeAddressHint")} defaultValue={suggested} required dir="ltr" pattern="[a-z0-9][a-z0-9\-]{1,46}[a-z0-9]" />
      <SubmitButton size="lg" className="w-full">{t("joinCta")}</SubmitButton>
    </form>
  );
}
