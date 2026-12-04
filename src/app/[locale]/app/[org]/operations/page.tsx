import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { buttonClass } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { OpsForm } from "@/components/operations/forms";
import { adjustStock, logTime, saveResource, toggleResource } from "@/lib/actions/operations";
import { hasOperations } from "@/lib/data/features";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Job = { id: string; kind: string; title: string; status: string; starts_at: string; ends_at: string; location: string | null };
type Res = { id: string; kind: string; name: string; unit: string | null; stock: number | null; min_stock: number | null; active: boolean };
const TABS = ["schedule", "resources", "workload", "time"] as const;
const tone: Record<string, string> = { planned: "bg-sky text-cassis", in_progress: "bg-accent text-on-accent", done: "bg-ok/12 text-ok", cancelled: "bg-ink/6 text-ink-soft line-through" };

/** Operations: a week of jobs, equipment and materials with stock, team workload, and my time log. */
export default async function Operations({ params, searchParams }: { params: Promise<{ locale: Locale; org: string }>; searchParams: Promise<{ tab?: string; w?: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  if (!(can("projects.view") || can("projects.view_all") || can("projects.manage")) || !(await hasOperations())) notFound();
  const sp = await searchParams;
  const tab = (TABS as readonly string[]).includes(sp.tab ?? "") ? sp.tab! : "schedule";
  const [t, format] = await Promise.all([getTranslations("ops"), getFormatter()]);
  const supabase = await createClient();
  const base = `/app/${ws.slug}/operations`;
  const manage = can("projects.manage");
  const card = "rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line";
  let body: React.ReactNode;

  if (tab === "schedule") {
    const now = new Date(); const offset = Number(sp.w) || 0;
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - now.getUTCDay() + offset * 7));
    const end = new Date(start); end.setUTCDate(start.getUTCDate() + 7);
    const { data } = await supabase.from("jobs").select("id, kind, title, status, starts_at, ends_at, location").eq("org_id", ws.id)
      .lt("starts_at", end.toISOString()).gt("ends_at", start.toISOString()).order("starts_at");
    const jobs = (data ?? []) as Job[];
    const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(start); d.setUTCDate(start.getUTCDate() + i); return d; });
    const key = (d: Date) => d.toISOString().slice(0, 10);
    body = (
      <div className="grid gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`${base}?w=${offset - 1}`} className={buttonClass("quiet", "sm")}>{t("prev")}</Link>
          <span className="min-w-48 text-center font-bold">{format.dateTime(start, { day: "numeric", month: "short" })} – {format.dateTime(new Date(end.getTime() - 864e5), { day: "numeric", month: "short", year: "numeric" })}</span>
          <Link href={`${base}?w=${offset + 1}`} className={buttonClass("quiet", "sm")}>{t("next")}</Link>
          {offset !== 0 && <Link href={base} className="text-sm font-semibold text-tunnel underline">{t("thisWeek")}</Link>}
        </div>
        <ol className="grid gap-3 md:grid-cols-4 xl:grid-cols-7 [&>*]:min-w-0" data-testid="schedule">
          {days.map((d) => {
            const dayJobs = jobs.filter((j) => key(new Date(j.starts_at)) <= key(d) && key(new Date(j.ends_at)) >= key(d));
            return (
              <li key={key(d)} className={`min-h-28 rounded-[16px] p-2 ring-1 ring-line ${key(d) === key(new Date()) ? "bg-sky/30" : "bg-paper"}`} data-day={key(d)}>
                <p className="mb-2 text-xs font-bold">{format.dateTime(d, { weekday: "short", day: "numeric", timeZone: "UTC" })}</p>
                <div className="grid gap-1.5">
                  {dayJobs.map((j) => (
                    <Link key={j.id} href={`${base}/job/${j.id}`} className={`block rounded-[10px] px-2 py-1.5 text-xs font-semibold ${tone[j.status]}`} data-job={j.title}>
                      <span className="block opacity-80">{format.dateTime(new Date(j.starts_at), { hour: "2-digit", minute: "2-digit" })} · {t(`k_${j.kind}`)}</span>
                      <span className="block truncate">{j.title}</span>
                    </Link>
                  ))}
                </div>
              </li>
            );
          })}
        </ol>
        {jobs.length === 0 && <p className="text-ink-soft">{t("noJobs")}</p>}
      </div>
    );
  } else if (tab === "resources") {
    const { data } = await supabase.from("resources").select("*").eq("org_id", ws.id).order("kind").order("name");
    const res = (data ?? []) as Res[];
    body = (
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] [&>*]:min-w-0">
        <section className={card} data-testid="resources">
          {res.length === 0 ? <p className="text-ink-soft">{t("noResources")}</p> : (
            <ul className="divide-y divide-line">
              {res.map((r) => {
                const low = r.kind === "material" && r.min_stock != null && (r.stock ?? 0) < r.min_stock;
                return (
                  <li key={r.id} className={`flex flex-wrap items-center gap-x-3 gap-y-1 py-3 text-sm ${r.active ? "" : "opacity-50"}`} data-resource={r.name}>
                    <span className="rounded-full bg-mist px-2 py-0.5 text-xs font-semibold">{t(`r_${r.kind}`)}</span><b>{r.name}</b>
                    {r.kind === "material" && <span className="tn-num" data-stock={r.stock ?? 0}>{t("stock")}: {Number(r.stock ?? 0).toLocaleString(locale)} {r.unit}</span>}
                    {low && <span className="rounded-full bg-bad/10 px-2 py-0.5 text-xs font-semibold text-bad">{t("low")}</span>}
                    {manage && r.kind === "material" && (
                      <OpsForm action={adjustStock} submit={t("save")} variant="quiet" size="sm" className="ms-auto flex items-end gap-2">
                        <input type="hidden" name="id" value={r.id} />
                        <TextField id={`stock-${r.id}`} name="stock" type="number" step="0.01" label={t("stock")} defaultValue={String(r.stock ?? 0)} className="w-28" />
                      </OpsForm>
                    )}
                    {manage && <OpsForm action={toggleResource} submit={r.active ? t("remove") : "↺"} variant="ghost" size="sm" className={r.kind === "material" ? "flex" : "ms-auto flex"}>
                      <input type="hidden" name="id" value={r.id} /><input type="hidden" name="active" value={String(!r.active)} /></OpsForm>}
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-3 text-xs text-ink-soft">{t("stockNote")}</p>
        </section>
        {manage && (
          <section className={card}>
            <h2 className="font-bold">{t("addRes")}</h2>
            <OpsForm action={saveResource} submit={t("addRes")} className="mt-3 grid gap-3" testId="resource-form">
              <input type="hidden" name="org" value={ws.id} />
              <label className="grid gap-1.5 text-sm font-semibold">{t("kind")}<select name="kind" className="h-11 rounded-[var(--radius-field)] border border-line bg-paper px-3 font-normal">
                {["machine", "equipment", "vehicle", "location", "material"].map((k) => <option key={k} value={k}>{t(`r_${k}`)}</option>)}</select></label>
              <TextField name="name" label={t("name")} required maxLength={120} />
              <div className="grid grid-cols-3 gap-2 [&>*]:min-w-0"><TextField name="unit" label={t("unit")} maxLength={20} /><TextField name="stock" type="number" step="0.01" label={t("stock")} /><TextField name="min" type="number" step="0.01" min={0} label={t("minStock")} /></div>
            </OpsForm>
          </section>
        )}
      </div>
    );
  } else if (tab === "workload") {
    const from = new Date(); const to = new Date(Date.now() + 13 * 864e5);
    const { data, error } = await supabase.rpc("team_workload", { p_org: ws.id, p_from: from.toISOString().slice(0, 10), p_to: to.toISOString().slice(0, 10) });
    const rows = (error ? [] : data ?? []) as { user_id: string; name: string; job_hours: number; logged_hours: number; billable_hours: number; open_tasks: number }[];
    body = error ? <p className="text-ink-soft">{t("e_forbidden")}</p> : (
      <div className="overflow-x-auto rounded-[var(--radius-panel)] bg-sheet p-4 ring-1 ring-line"><table className="w-full min-w-[560px] text-sm" data-testid="workload">
        <thead><tr className="text-ink-soft">{["w_member", "w_job", "w_logged", "w_billable", "w_tasks"].map((k) => <th key={k} className="py-2 text-start">{t(k)}</th>)}</tr></thead>
        <tbody className="divide-y divide-line">{rows.map((r) => <tr key={r.user_id}><td className="py-2 font-semibold">{r.name}</td><td className="tn-num">{r.job_hours}</td><td className="tn-num">{r.logged_hours}</td><td className="tn-num">{r.billable_hours}</td><td className="tn-num">{r.open_tasks}</td></tr>)}</tbody>
      </table></div>
    );
  } else {
    const { data: me } = await supabase.auth.getUser();
    const [{ data: te }, { data: pj }] = await Promise.all([
      supabase.from("time_entries").select("id, work_date, minutes, note, billable, job_id, project_id").eq("org_id", ws.id).eq("user_id", me.user!.id).order("work_date", { ascending: false }).limit(60),
      supabase.from("projects").select("id, title").eq("org_id", ws.id).eq("status", "active").order("title").limit(100),
    ]);
    const entries = (te ?? []) as { id: string; work_date: string; minutes: number; note: string | null; billable: boolean }[];
    body = (
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] [&>*]:min-w-0">
        <section className={card} data-testid="my-time">
          {entries.length === 0 ? <p className="text-ink-soft">{t("noTime")}</p> : (
            <>
              <p className="font-bold">{t("total", { h: (entries.reduce((a, e) => a + e.minutes, 0) / 60).toFixed(1) })}</p>
              <ul className="mt-2 divide-y divide-line text-sm">{entries.map((e) => <li key={e.id} className="flex gap-3 py-2"><span className="tn-num">{format.dateTime(new Date(e.work_date), { dateStyle: "short" })}</span><b className="tn-num">{(e.minutes / 60).toFixed(2)}h</b><span className="text-ink-soft">{e.note}</span>{e.billable && <span className="ms-auto text-xs text-ok">{t("billable")}</span>}</li>)}</ul>
            </>
          )}
        </section>
        <section className={card}>
          <h2 className="font-bold">{t("logTime")}</h2>
          <OpsForm action={logTime} submit={t("logTime")} className="mt-3 grid gap-3" testId="time-form">
            <input type="hidden" name="org" value={ws.id} />
            <div className="grid grid-cols-2 gap-2 [&>*]:min-w-0"><TextField name="date" type="date" label={t("date")} defaultValue={new Date().toISOString().slice(0, 10)} required /><TextField name="minutes" type="number" min={1} max={1440} label={t("minutes")} required /></div>
            <label className="grid gap-1.5 text-sm font-semibold">{t("project")}<select name="project" className="h-11 rounded-[var(--radius-field)] border border-line bg-paper px-3 font-normal"><option value="">{t("none")}</option>{((pj ?? []) as { id: string; title: string }[]).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
            <TextField name="note" label={t("note")} maxLength={500} />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="billable" defaultChecked className="size-4" />{t("billable")}</label>
          </OpsForm>
        </section>
      </div>
    );
  }

  return (
    <div className="mx-auto min-w-0 max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="display text-5xl text-tunnel">{t("title")}</h1><p className="mt-2 max-w-[60ch] text-ink-soft">{t("sub")}</p></div>
        {manage && <Link href={`${base}/job/new`} className={buttonClass("primary")}>{t("newJob")}</Link>}
      </div>
      <div className="mt-6 flex flex-wrap gap-2">
        {TABS.filter((k) => k !== "workload" || can("projects.view_all")).map((k) => <Link key={k} href={`${base}?tab=${k}`} aria-current={tab === k ? "page" : undefined}
          className={`rounded-full px-4 py-2 text-sm font-semibold ring-1 ${tab === k ? "bg-ink text-paper ring-ink" : "ring-line hover:ring-ink"}`}>{t(`tab_${k}`)}</Link>)}
      </div>
      <div className="mt-6">{body}</div>
    </div>
  );
}
