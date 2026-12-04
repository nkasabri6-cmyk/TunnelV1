"use client";
import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { addEntry, logTime, saveContact, saveProject, saveTask, type BizState } from "@/lib/actions/biz";
import { SelectField, TextArea, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { Notice } from "@/components/ui/notice";

type Opt = { id: string; label: string };
type Action = (s: BizState, f: FormData) => Promise<BizState>;

/** Form shell: shows the server result and resets after a successful create (when `resetOnOk`). */
function ActionForm({ action, hidden, children, cta, resetOnOk, className = "grid gap-4" }: {
  action: Action; hidden: Record<string, string | undefined>; children: ReactNode; cta: string; resetOnOk?: boolean; className?: string;
}) {
  const t = useTranslations("biz");
  const [state, run] = useActionState<BizState, FormData>(action, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state?.ok && resetOnOk) ref.current?.reset(); }, [state, resetOnOk]);
  return (
    <form ref={ref} action={run} className={className}>
      {Object.entries(hidden).map(([k, v]) => v !== undefined && <input key={k} type="hidden" name={k} value={v} />)}
      {state?.error && <Notice tone="bad">{t(`err_${state.error}`)}</Notice>}
      {state?.ok && <Notice tone="ok">{t(`ok_${state.ok}`)}</Notice>}
      {children}
      <div><SubmitButton>{cta}</SubmitButton></div>
    </form>
  );
}

const options = (list: Opt[], none?: string) => (
  <>
    {none !== undefined && <option value="">{none}</option>}
    {list.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
  </>
);

// ------------------------------------------------------------------ contact
export type ContactValues = {
  id?: string; kind: string; name: string; company: string | null; email: string | null; phone: string | null; tax_id: string | null;
  address: string | null; notes: string | null; source: string; lead_stage: string | null; tags: string[];
};
export function ContactForm({ orgId, orgSlug, value }: { orgId: string; orgSlug: string; value?: ContactValues }) {
  const t = useTranslations("biz");
  const v = value;
  return (
    <ActionForm action={saveContact} hidden={{ org_id: orgId, org_slug: orgSlug, id: v?.id }} cta={v?.id ? t("save") : t("createContact")}>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField name="kind" label={t("kind")} defaultValue={v?.kind ?? "client"}>
          {(["client", "lead", "supplier", "subcontractor"] as const).map((k) => <option key={k} value={k}>{t(`kind_${k}`)}</option>)}
        </SelectField>
        <SelectField name="lead_stage" label={t("leadStage")} hint={t("leadStageHint")} defaultValue={v?.lead_stage ?? ""}>
          <option value="">—</option>
          {(["new", "contacted", "proposal", "won", "lost"] as const).map((k) => <option key={k} value={k}>{t(`stage_${k}`)}</option>)}
        </SelectField>
        <TextField name="name" label={t("contactName")} required maxLength={160} defaultValue={v?.name} />
        <TextField name="company" label={t("company")} maxLength={160} defaultValue={v?.company ?? ""} />
        <TextField name="email" type="email" dir="ltr" label={t("email")} defaultValue={v?.email ?? ""} />
        <TextField name="phone" type="tel" dir="ltr" label={t("phone")} maxLength={30} defaultValue={v?.phone ?? ""} />
        <TextField name="tax_id" dir="ltr" label={t("taxId")} maxLength={20} defaultValue={v?.tax_id ?? ""} />
        <SelectField name="source" label={t("source")} defaultValue={v?.source ?? "direct"}>
          {(["direct", "referral", "social", "website", "marketplace", "other"] as const).map((k) => <option key={k} value={k}>{t(`source_${k}`)}</option>)}
        </SelectField>
      </div>
      <TextField name="address" label={t("address")} maxLength={300} defaultValue={v?.address ?? ""} />
      <TextField name="tags" label={t("tags")} hint={t("tagsHint")} defaultValue={v?.tags.join(", ") ?? ""} />
      <TextArea name="notes" label={t("notes")} maxLength={8000} defaultValue={v?.notes ?? ""} />
    </ActionForm>
  );
}

// ------------------------------------------------------------------ project
export type ProjectValues = {
  id?: string; title: string; description: string | null; client_id: string | null; status: string; start_date: string | null;
  due_date: string | null; budget: number | null; manager_id: string | null;
};
export function ProjectForm({ orgId, orgSlug, value, clients, members }: { orgId: string; orgSlug: string; value?: ProjectValues; clients: Opt[]; members: Opt[] }) {
  const t = useTranslations("biz");
  const v = value;
  return (
    <ActionForm action={saveProject} hidden={{ org_id: orgId, org_slug: orgSlug, id: v?.id }} cta={v?.id ? t("save") : t("createProject")}>
      <TextField name="title" label={t("projectTitle")} required minLength={2} maxLength={160} defaultValue={v?.title} />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField name="client_id" label={t("client")} defaultValue={v?.client_id ?? ""}>{options(clients, t("noClient"))}</SelectField>
        <SelectField name="manager_id" label={t("manager")} defaultValue={v?.manager_id ?? ""}>{options(members, "—")}</SelectField>
        <SelectField name="status" label={t("status")} defaultValue={v?.status ?? "active"}>
          {(["planning", "active", "on_hold", "done", "cancelled"] as const).map((k) => <option key={k} value={k}>{t(`pstatus_${k}`)}</option>)}
        </SelectField>
        <TextField name="budget" type="number" min={0} step="0.01" inputMode="decimal" label={t("budget")} hint={t("budgetHint")}
          defaultValue={v?.budget != null ? v.budget / 100 : ""} />
        <TextField name="start_date" type="date" label={t("startDate")} defaultValue={v?.start_date ?? ""} />
        <TextField name="due_date" type="date" label={t("dueDate")} defaultValue={v?.due_date ?? ""} />
      </div>
      <TextArea name="description" label={t("description")} maxLength={8000} defaultValue={v?.description ?? ""} />
    </ActionForm>
  );
}

// --------------------------------------------------------------------- task
export function TaskForm({ orgId, projectId, projects, members, compact }: { orgId: string; projectId?: string; projects?: Opt[]; members: Opt[]; compact?: boolean }) {
  const t = useTranslations("biz");
  return (
    <ActionForm action={saveTask} hidden={{ org_id: orgId, ...(projectId ? { project_id: projectId } : {}) }} cta={t("addTask")} resetOnOk
      className={compact ? "grid gap-3" : "grid gap-4"}>
      <TextField name="title" label={t("taskTitle")} required maxLength={200} />
      <div className="grid gap-3 sm:grid-cols-3">
        {!projectId && projects && <SelectField name="project_id" label={t("project")} defaultValue="">{options(projects, t("noProject"))}</SelectField>}
        <SelectField name="assignee_id" label={t("assignee")} defaultValue="">{options(members, t("unassigned"))}</SelectField>
        <SelectField name="priority" label={t("priority")} defaultValue="normal">
          {(["low", "normal", "high", "urgent"] as const).map((k) => <option key={k} value={k}>{t(`prio_${k}`)}</option>)}
        </SelectField>
        <TextField name="due_date" type="date" label={t("dueDate")} />
      </div>
      {!compact && <TextArea name="description" label={t("description")} maxLength={8000} />}
    </ActionForm>
  );
}

// --------------------------------------------------------------------- time
export function TimeForm({ orgId, projectId, projects }: { orgId: string; projectId?: string; projects?: Opt[] }) {
  const t = useTranslations("biz");
  return (
    <ActionForm action={logTime} hidden={{ org_id: orgId, ...(projectId ? { project_id: projectId } : {}) }} cta={t("logTime")} resetOnOk className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-3">
        {!projectId && projects && <SelectField name="project_id" label={t("project")} defaultValue="">{options(projects, t("noProject"))}</SelectField>}
        <TextField name="hours" type="number" min={0.25} max={24} step="0.25" inputMode="decimal" label={t("hours")} required />
        <TextField name="work_date" type="date" label={t("date")} />
      </div>
      <TextField name="note" label={t("note")} maxLength={500} />
    </ActionForm>
  );
}

// ------------------------------------------------------------------ finance
export function EntryForm({ orgId, categories, contacts, projects, media }: {
  media?: boolean; orgId: string; categories: { income: readonly string[]; expense: readonly string[] }; contacts: Opt[]; projects: Opt[];
}) {
  const t = useTranslations("biz");
  return (
    <ActionForm action={addEntry} hidden={{ org_id: orgId }} cta={t("addEntry")} resetOnOk>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField name="kind" label={t("entryKind")} defaultValue="expense">
          <option value="expense">{t("expense")}</option>
          <option value="income">{t("income")}</option>
        </SelectField>
        <SelectField name="category" label={t("category")} defaultValue="general">
          <optgroup label={t("income")}>{categories.income.map((c) => <option key={`i-${c}`} value={c}>{t(`cat_${c}`)}</option>)}</optgroup>
          <optgroup label={t("expense")}>{categories.expense.filter((c) => c !== "general").map((c) => <option key={`e-${c}`} value={c}>{t(`cat_${c}`)}</option>)}</optgroup>
        </SelectField>
        <TextField name="amount" type="number" min={0.01} step="0.01" inputMode="decimal" label={t("amount")} required />
        <TextField name="entry_date" type="date" label={t("date")} />
        <SelectField name="contact_id" label={t("contact")} defaultValue="">{options(contacts, "—")}</SelectField>
        <SelectField name="project_id" label={t("project")} defaultValue="">{options(projects, t("noProject"))}</SelectField>
      </div>
      <label className="flex items-center gap-2 text-[0.95rem]">
        <input type="checkbox" name="vat_included" defaultChecked className="size-4 accent-tunnel" />
        {t("vatIncluded")}
      </label>
      {media && (
        <label className="flex items-start gap-2 text-[0.95rem]">
          <input type="checkbox" name="is_media" className="mt-1 size-4 accent-tunnel" />
          <span>{t("isMedia")}<span className="block text-sm text-ink-soft">{t("isMediaHint")}</span></span>
        </label>
      )}
      <TextField name="description" label={t("description")} maxLength={500} />
    </ActionForm>
  );
}
