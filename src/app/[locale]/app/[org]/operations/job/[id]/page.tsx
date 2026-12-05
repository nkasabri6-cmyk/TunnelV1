import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { TextField } from "@/components/ui/field";
import { OpsForm } from "@/components/operations/forms";
import { JobForm } from "@/components/operations/job-form";
import { addCrew, addJobResource, assignMachine, logTime, removeCrew, removeJobResource } from "@/lib/actions/operations";
import { hasOperations } from "@/lib/data/features";
import { jobKindsFor } from "@/lib/domain/modules";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

/** One job: details, crew, equipment and materials (no double-booking), and time logged on it. */
export default async function JobPage({ params }: { params: Promise<{ locale: Locale; org: string; id: string }> }) {
  const { locale, org, id } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  if (!(await hasOperations())) notFound();
  const [t, format] = await Promise.all([getTranslations("ops"), getFormatter()]);
  const supabase = await createClient();
  const { data: job } = await supabase.from("jobs").select("*").eq("id", id).eq("org_id", ws.id).maybeSingle();
  if (!job) notFound();
  const manage = can("projects.manage");
  const [{ data: crew }, { data: jr }, { data: res }, { data: members }, { data: cl }, { data: pj }, { data: te }] = await Promise.all([
    supabase.from("job_crew").select("user_id, role").eq("job_id", id),
    supabase.from("job_resources").select("resource_id, qty").eq("job_id", id),
    supabase.from("resources").select("id, kind, name, unit").eq("org_id", ws.id).eq("active", true).order("name"),
    supabase.from("memberships").select("user_id, profiles(full_name)").eq("org_id", ws.id),
    supabase.from("contacts").select("id, name").eq("org_id", ws.id).eq("kind", "client").order("name").limit(200),
    supabase.from("projects").select("id, title").eq("org_id", ws.id).order("title").limit(200),
    supabase.from("time_entries").select("minutes").eq("job_id", id),
  ]);
  const people = ((members ?? []) as unknown as { user_id: string; profiles: { full_name: string | null } | null }[]).map((m) => ({ user_id: m.user_id, full_name: m.profiles?.full_name ?? null }));
  const pname = new Map(people.map((m) => [m.user_id, m.full_name ?? "—"]));
  const resources = (res ?? []) as { id: string; kind: string; name: string; unit: string | null }[];
  const rname = new Map(resources.map((r) => [r.id, r]));
  const onJob = (jr ?? []) as { resource_id: string; qty: number }[];
  const crewRows = (crew ?? []) as { user_id: string; role: string | null }[];
  const logged = ((te ?? []) as { minutes: number }[]).reduce((a, x) => a + x.minutes, 0);
  const card = "rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line";
  const sel = "h-10 min-w-0 rounded-[var(--radius-field)] border border-line bg-paper px-2";
  return (
    <div className="mx-auto grid min-w-0 max-w-5xl gap-6 [&>*]:min-w-0">
      <div>
        <Link href={`/app/${ws.slug}/operations`} className="text-sm font-semibold text-tunnel underline">{t("title")}</Link>
        <h1 className="display mt-2 text-4xl text-tunnel">{job.title}</h1>
        <p className="mt-1 text-ink-soft">{t(`k_${job.kind}`)} · {format.dateTime(new Date(job.starts_at), { dateStyle: "medium", timeStyle: "short" })} – {format.dateTime(new Date(job.ends_at), { timeStyle: "short" })} · <span data-testid="job-status">{t(`s_${job.status}`)}</span></p>
      </div>
      <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
        <section className={card} data-testid="crew">
          <h2 className="font-bold">{t("crew")}</h2>
          <ul className="mt-2 grid gap-1 text-sm">{crewRows.map((c) => (
            <li key={c.user_id} className="flex items-center gap-2"><b>{pname.get(c.user_id)}</b>{c.role && <span className="text-ink-soft">· {c.role}</span>}
              {manage && <OpsForm action={removeCrew} submit={t("remove")} variant="ghost" size="sm" className="ms-auto flex"><input type="hidden" name="job" value={id} /><input type="hidden" name="user" value={c.user_id} /></OpsForm>}</li>))}</ul>
          {manage && (
            <OpsForm action={addCrew} submit={t("addCrew")} variant="quiet" size="sm" className="mt-3 flex flex-wrap items-end gap-2">
              <input type="hidden" name="job" value={id} />
              <select name="user" aria-label={t("crew")} className={sel}>{people.filter((m) => !crewRows.some((c) => c.user_id === m.user_id)).map((m) => <option key={m.user_id} value={m.user_id}>{m.full_name ?? "—"}</option>)}</select>
              <input name="role" placeholder={t("role")} aria-label={t("role")} maxLength={60} className={`${sel} w-32`} />
            </OpsForm>
          )}
        </section>
        <section className={card} data-testid="job-resources">
          <h2 className="font-bold">{t("resources")}</h2>
          <ul className="mt-2 grid gap-1 text-sm">{onJob.map((r) => (
            <li key={r.resource_id} className="flex items-center gap-2"><span className="rounded-full bg-mist px-2 py-0.5 text-xs">{t(`r_${rname.get(r.resource_id)?.kind ?? "equipment"}`)}</span><b>{rname.get(r.resource_id)?.name}</b>
              {rname.get(r.resource_id)?.kind === "material" && <span className="tn-num">× {r.qty} {rname.get(r.resource_id)?.unit}</span>}
              {manage && <OpsForm action={removeJobResource} submit={t("remove")} variant="ghost" size="sm" className="ms-auto flex"><input type="hidden" name="job" value={id} /><input type="hidden" name="resource" value={r.resource_id} /></OpsForm>}</li>))}</ul>
          {manage && job.kind === "production_run" && resources.some((r) => r.kind === "machine") && !onJob.some((r) => rname.get(r.resource_id)?.kind === "machine") && (
            <OpsForm action={assignMachine} submit={t("assignMachine")} variant="primary" size="sm" className="mt-3 flex flex-wrap items-center gap-2" testId="assign-machine">
              <input type="hidden" name="job" value={id} />
            </OpsForm>
          )}
          {manage && resources.length > 0 && (
            <OpsForm action={addJobResource} submit={t("addResource")} variant="quiet" size="sm" className="mt-3 flex flex-wrap items-end gap-2" testId="add-resource">
              <input type="hidden" name="job" value={id} />
              <select name="resource" aria-label={t("resources")} className={sel}>{resources.map((r) => <option key={r.id} value={r.id}>{t(`r_${r.kind}`)} · {r.name}</option>)}</select>
              <input name="qty" type="number" step="0.01" min="0.01" defaultValue="1" aria-label={t("qty")} className={`${sel} w-24`} />
            </OpsForm>
          )}
        </section>
      </div>
      {manage ? <JobForm org={ws.id} slug={ws.slug} locale={locale} kinds={[...new Set([...jobKindsFor(ws.business_types), job.kind])]} clients={(cl ?? []) as { id: string; name: string }[]} projects={(pj ?? []) as { id: string; title: string }[]} job={job} />
        : job.notes && <p className="whitespace-pre-line">{job.notes}</p>}
      <section className={card}>
        <h2 className="font-bold">{t("logTime")} <span className="tn-num text-sm font-normal text-ink-soft">({t("total", { h: (logged / 60).toFixed(1) })})</span></h2>
        <OpsForm action={logTime} submit={t("logTime")} variant="quiet" size="sm" className="mt-2 flex flex-wrap items-end gap-2" testId="job-time">
          <input type="hidden" name="org" value={ws.id} /><input type="hidden" name="job" value={id} /><input type="hidden" name="billable" value="on" />
          <TextField id="jt-date" name="date" type="date" label={t("date")} defaultValue={new Date().toISOString().slice(0, 10)} required />
          <TextField id="jt-min" name="minutes" type="number" min={1} max={1440} label={t("minutes")} required />
          <TextField id="jt-note" name="note" label={t("note")} maxLength={500} />
        </OpsForm>
      </section>
    </div>
  );
}
