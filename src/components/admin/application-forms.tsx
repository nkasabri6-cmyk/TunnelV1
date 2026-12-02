"use client";
import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { assignApplication, cancelInvite, inviteApplicant, noteApplication, reviewApplication, saveOnboardingSettings, type AppAdminState } from "@/lib/actions/applications";
import { SelectField, TextArea, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { Notice } from "@/components/ui/notice";

function useForm(fn: (s: AppAdminState, f: FormData) => Promise<AppAdminState>) {
  return useActionState<AppAdminState, FormData>(fn, null);
}
function Msg({ state }: { state: AppAdminState }) {
  const te = useTranslations("errors");
  const t = useTranslations("applications");
  if (state?.error) return <Notice tone="bad">{t.has(`err_${state.error}`) ? t(`err_${state.error}`) : te(state.error)}</Notice>;
  if (state?.ok && !state.link) return <Notice tone="ok">{t("saved")}</Notice>;
  return null;
}

export function StatusForm({ app, current }: { app: string; current: string }) {
  const t = useTranslations("applications");
  const [state, action] = useForm(reviewApplication);
  const options = current === "joined_only_suspend" ? ["suspended"] : ["in_review", "needs_info", "approved", "rejected", "suspended"].filter((s) => s !== current);
  return (
    <form action={action} className="grid gap-3">
      <Msg state={state} />
      <input type="hidden" name="app" value={app} />
      <SelectField name="status" id="status" label={t("changeStatus")} defaultValue={options.includes("approved") ? "approved" : options[0]}>
        {options.map((s) => <option key={s} value={s}>{t(`st_${s}`)}</option>)}
      </SelectField>
      <TextArea name="note" id="status-note" label={t("decisionNote")} hint={t("decisionNoteHint")} rows={2} maxLength={2000} />
      <SubmitButton className="justify-self-start">{t("saveStatus")}</SubmitButton>
    </form>
  );
}

export function NoteForm({ app }: { app: string }) {
  const t = useTranslations("applications");
  const [state, action] = useForm(noteApplication);
  return (
    <form action={action} className="grid gap-3">
      <Msg state={state} />
      <input type="hidden" name="app" value={app} />
      <TextArea name="note" id="note" label={t("addNote")} rows={2} maxLength={2000} required />
      <SubmitButton variant="quiet" className="justify-self-start">{t("saveNote")}</SubmitButton>
    </form>
  );
}

export function AssignForm({ app, current, staff }: { app: string; current: string | null; staff: { id: string; label: string }[] }) {
  const t = useTranslations("applications");
  const [state, action] = useForm(assignApplication);
  return (
    <form action={action} className="grid gap-3">
      <Msg state={state} />
      <input type="hidden" name="app" value={app} />
      <SelectField name="user" id="assignee" label={t("assignee")} defaultValue={current ?? ""}>
        <option value="">{t("nobody")}</option>
        {staff.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
      </SelectField>
      <SubmitButton variant="quiet" className="justify-self-start">{t("assign")}</SubmitButton>
    </form>
  );
}

export function InviteForms({ app, status, sent, expires }: { app: string; status: string; sent: number; expires: string | null }) {
  const t = useTranslations("applications");
  const [state, action] = useForm(inviteApplicant);
  const [cState, cAction] = useForm(cancelInvite);
  const [copied, setCopied] = useState(false);
  if (!["approved", "invited"].includes(status)) return <p className="text-ink-soft">{t("inviteAfterApproval")}</p>;
  return (
    <div className="grid gap-3">
      {status === "invited" && <p className="text-[0.95rem]">{t("inviteOpen", { n: sent, date: expires ?? "" })}</p>}
      <Msg state={state} /><Msg state={cState} />
      {state?.link && (
        <div className="grid gap-2 rounded-[14px] bg-cream p-4">
          <p className="text-sm font-semibold">{t("inviteLinkOnce")}</p>
          <code dir="ltr" className="break-all text-sm" data-testid="invite-link">{state.link}</code>
          <button type="button" className="justify-self-start text-sm font-semibold text-tunnel underline" onClick={() => { navigator.clipboard?.writeText(state.link!); setCopied(true); }}>
            {copied ? t("copied") : t("copyLink")}
          </button>
          <p className="text-sm text-ink-soft">{t("noEmailService")}</p>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <form action={action}><input type="hidden" name="app" value={app} /><SubmitButton>{status === "invited" ? t("resendInvite") : t("sendInvite")}</SubmitButton></form>
        {status === "invited" && <form action={cAction}><input type="hidden" name="app" value={app} /><SubmitButton variant="quiet">{t("cancelInvite")}</SubmitButton></form>}
      </div>
    </div>
  );
}

export function SettingsForm({ ttl, requireTax }: { ttl: number; requireTax: boolean }) {
  const t = useTranslations("applications");
  const [state, action] = useForm(saveOnboardingSettings);
  return (
    <form action={action} className="grid gap-4 sm:max-w-md">
      <Msg state={state} />
      <TextField name="ttl" type="number" min={1} max={30} label={t("ttl")} defaultValue={ttl} />
      <label className="flex items-center gap-3"><input type="checkbox" name="require_tax" defaultChecked={requireTax} className="size-5 accent-[var(--color-tunnel)]" />{t("requireTax")}</label>
      <SubmitButton variant="quiet" className="justify-self-start">{t("saveSettings")}</SubmitButton>
    </form>
  );
}

export function StatusPill({ status, label }: { status: string; label: string }) {
  const tone = status === "joined" || status === "approved" ? "bg-ok/10 text-ok" : status === "rejected" || status === "suspended" ? "bg-wine-tint text-wine"
    : status === "new" ? "bg-tunnel-tint text-tunnel" : "bg-mist text-ink";
  return <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${tone}`}>{label}</span>;
}
