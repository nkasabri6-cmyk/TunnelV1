import { getTranslations } from "next-intl/server";
import { TextArea, TextField } from "@/components/ui/field";
import { JobLists, OpsForm } from "./forms";
import { saveJob } from "@/lib/actions/operations";

type Job = { id?: string; kind: string; title: string; status?: string; starts_at: string; ends_at: string; location: string | null; client_id: string | null; project_id: string | null; notes: string | null;
  checklist: { text: string; done: boolean }[]; measurements: { label: string; width_cm: number; height_cm: number; qty: number; material: string }[] };
const local = (d: string) => (d ? new Date(new Date(d).getTime() - new Date(d).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "");

/** Job form, shared by new and edit pages. */
export async function JobForm({ org, slug, locale, kinds, job, clients, projects }: { org: string; slug: string; locale: string; kinds: string[]; job: Job; clients: { id: string; name: string }[]; projects: { id: string; title: string }[] }) {
  const t = await getTranslations("ops");
  const sel = "h-11 w-full min-w-0 rounded-[var(--radius-field)] border border-line bg-sheet px-3 font-normal";
  return (
    <OpsForm action={saveJob} submit={job.id ? t("save") : t("create")} className="grid gap-5" testId="job-form">
      <input type="hidden" name="org" value={org} /><input type="hidden" name="slug" value={slug} /><input type="hidden" name="locale" value={locale} />
      {job.id && <input type="hidden" name="id" value={job.id} />}
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_14rem] [&>*]:min-w-0">
        <TextField name="title" label={t("jobTitle")} required minLength={2} maxLength={160} defaultValue={job.title} />
        <label className="grid gap-1.5 font-semibold">{t("kind")}<select name="kind" defaultValue={job.kind} className={sel}>{kinds.map((k) => <option key={k} value={k}>{t(`k_${k}`)}</option>)}</select></label>
      </div>
      <div className="grid gap-3 sm:grid-cols-3 [&>*]:min-w-0">
        <TextField name="starts" type="datetime-local" label={t("starts")} required defaultValue={local(job.starts_at)} />
        <TextField name="ends" type="datetime-local" label={t("ends")} required defaultValue={local(job.ends_at)} />
        {job.id ? <label className="grid gap-1.5 font-semibold">{t("status")}<select name="status" defaultValue={job.status} className={sel}>{["planned", "in_progress", "done", "cancelled"].map((s) => <option key={s} value={s}>{t(`s_${s}`)}</option>)}</select></label> : <span />}
      </div>
      <TextField name="location" label={t("location")} maxLength={200} defaultValue={job.location ?? ""} />
      <div className="grid gap-3 sm:grid-cols-2 [&>*]:min-w-0">
        <label className="grid gap-1.5 font-semibold">{t("client")}<select name="client" defaultValue={job.client_id ?? ""} className={sel}><option value="">{t("none")}</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label className="grid gap-1.5 font-semibold">{t("project")}<select name="project" defaultValue={job.project_id ?? ""} className={sel}><option value="">{t("none")}</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
      </div>
      <JobLists checklist={job.checklist} measurements={job.measurements} showMeasurements={kinds.some((k) => k === "measurement" || k === "installation") || job.measurements.length > 0} />
      <TextArea name="notes" label={t("notes")} maxLength={4000} rows={3} defaultValue={job.notes ?? ""} />
    </OpsForm>
  );
}
