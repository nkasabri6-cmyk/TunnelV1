import { israelToday } from "@/lib/domain/dates";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { buttonClass } from "@/components/ui/button";
import { Notice, StatusPill } from "@/components/ui/notice";
import { PROJECT_STATUSES } from "@/lib/data/biz";
import { shekelFmt } from "@/lib/domain/documents";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Row = { id: string; title: string; status: string; due_date: string | null; budget: number | null; contacts: { name: string } | null; tasks: { status: string }[] };

export default async function ProjectsPage({ params, searchParams }: { params: Promise<{ locale: Locale; org: string }>; searchParams: Promise<{ status?: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  const t = await getTranslations("biz");
  const format = await getFormatter();
  if (!can("projects.view") && !can("projects.view_all") && !can("projects.manage")) return <Notice tone="warn">{t("noAccess")}</Notice>;
  const st = (await searchParams).status;
  const filter = st === "all" ? null : (PROJECT_STATUSES as readonly string[]).includes(st ?? "") ? st! : "open";
  const supabase = await createClient();
  let q = supabase.from("projects").select("id,title,status,due_date,budget,contacts(name),tasks(status)").eq("org_id", ws.id).order("due_date", { ascending: true, nullsFirst: false }).limit(300);
  if (filter === "open") q = q.in("status", ["planning", "active", "on_hold"]); else if (filter) q = q.eq("status", filter);
  const rows = ((await q).data ?? []) as unknown as Row[];
  const base = `/app/${ws.slug}/projects`;
  const tab = (on: boolean) => `inline-flex h-10 items-center rounded-full px-4 font-semibold ${on ? "bg-tunnel text-paper" : "hover:bg-ink/5"}`;
  const today = israelToday();

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="display text-5xl text-tunnel">{t("projectsTitle")}</h1>
        {can("projects.manage") && <Link href={`${base}/new`} className={buttonClass("primary")}>{t("newProject")}</Link>}
      </div>
      <p className="mt-3 max-w-[64ch] text-ink-soft">{t("projectsIntro")}</p>
      <nav className="mt-6 flex flex-wrap gap-2">
        {["open", "done", "cancelled", "all"].map((k) => (
          <Link key={k} href={`${base}?status=${k}`} className={tab((filter ?? "all") === k)}>{t(`pfilter_${k}`)}</Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <div className="mt-10 rounded-[var(--radius-panel)] border border-dashed border-line p-8 text-center">
          <p className="text-ink-soft">{t("noProjects")}</p>
          {can("projects.manage") && <Link href={`${base}/new`} className={`${buttonClass("quiet")} mt-4`}>{t("newProject")}</Link>}
        </div>
      ) : (
        <ul className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((p) => {
            const done = p.tasks.filter((x) => x.status === "done").length;
            const pct = p.tasks.length ? Math.round((done / p.tasks.length) * 100) : 0;
            const late = p.due_date && p.due_date < today && !["done", "cancelled"].includes(p.status);
            return (
              <li key={p.id}>
                <Link href={`${base}/${p.id}`} className="group block h-full rounded-[var(--radius-panel)] border border-line bg-sheet p-5 transition-colors hover:border-tunnel">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="text-lg font-extrabold leading-snug group-hover:text-tunnel">{p.title}</h2>
                    <StatusPill status={p.status === "active" ? "pending" : p.status === "done" ? "approved" : p.status === "on_hold" ? "needs_info" : "none"}>{t(`pstatus_${p.status}`)}</StatusPill>
                  </div>
                  <p className="mt-1 text-sm text-ink-soft">{p.contacts?.name ?? t("internalProject")}</p>
                  <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={t("progress")}>
                    <div className="h-full rounded-full bg-tunnel" style={{ width: `${pct}%` }} />
                  </div>
                  <p className="mt-2 flex justify-between text-sm text-ink-soft tabular-nums">
                    <span>{t("tasksDone", { done, total: p.tasks.length })}</span>
                    {p.due_date && <span className={late ? "font-bold text-bad" : ""}>{format.dateTime(new Date(p.due_date), { dateStyle: "medium" })}</span>}
                  </p>
                  {p.budget != null && <p className="mt-1 text-sm text-ink-soft">{t("budget")}: <span className="tabular-nums">{shekelFmt(p.budget, locale)}</span></p>}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
