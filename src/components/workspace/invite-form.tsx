"use client";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { inviteMember, type FormState } from "@/lib/actions/workspace";
import { SelectField, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { Notice } from "@/components/ui/notice";
import { CopyButton } from "./copy-button";

export function InviteForm({ orgId, roles, origin }: { orgId: string; roles: { id: string; label: string }[]; origin: string }) {
  const t = useTranslations("team");
  const te = useTranslations("errors");
  const [state, action] = useActionState<FormState, FormData>(inviteMember, null);
  const link = state?.data?.token ? `${origin}/invite/${state.data.token}` : null;
  return (
    <div className="grid gap-4">
      {state?.error && <Notice tone="bad">{te(state.error)}</Notice>}
      {link && (
        <Notice tone="ok">
          <p>{t("inviteCreated", { email: state!.data!.email })}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <code className="max-w-full truncate rounded-md bg-paper px-2 py-1 text-xs text-ink" dir="ltr">{link}</code>
            <CopyButton text={link} />
          </div>
        </Notice>
      )}
      <form action={action} className="grid gap-4 sm:grid-cols-[1.4fr_1fr_auto] sm:items-end">
        <input type="hidden" name="org_id" value={orgId} />
        <TextField name="email" type="email" label={t("inviteEmail")} required dir="ltr" autoComplete="off" />
        <SelectField name="role_id" label={t("inviteRole")} required defaultValue={roles.find((r) => r.label)?.id}>
          {roles.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
        </SelectField>
        <SubmitButton>{t("inviteCta")}</SubmitButton>
      </form>
      <p className="text-sm text-ink-soft">{t("inviteEmailNote")}</p>
    </div>
  );
}
