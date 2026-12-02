import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { buttonClass } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/notice";
import { BUILT_PLANNED, PLANNED_MODULES } from "@/lib/domain/modules";
import { shekelFmt } from "@/lib/domain/documents";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { MyDay } from "@/components/biz/my-day";

export default async function Overview({ params }: { params: Promise<{ locale: Locale; org: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { profile, ws, can } = await requireWorkspace(locale, org);
  // employees get their own simple home; owners and managers (team management) keep the business dashboard
  if (!can("members.manage") && !ws.business_types.every((b) => b === "customer")) return <MyDay ws={ws} profile={profile} can={can} />;
  const t = await getTranslations("dashboard");
  const tv = await getTranslations("vendorStatus");
  const tp = await getTranslations("planned");
  const format = await getFormatter();
  const supabase = await createClient();

  const [{ count: members }, audit] = await Promise.all([
    supabase.from("memberships").select("*", { count: "exact", head: true }).eq("org_id", ws.id),
    can("audit.view")
      ? supabase.from("audit_logs").select("id,action,created_at").eq("org_id", ws.id).order("created_at", { ascending: false }).limit(8)
      : Promise.resolve({ data: null }),
  ]);

  const planned = [...new Set(ws.business_types.flatMap((b) => PLANNED_MODULES[b] ?? []))].filter((m) => !BUILT_PLANNED.includes(m));
  const tb = await getTranslations("biz");
  const today = new Date().toISOString().slice(0, 10);
  const monthStart = today.slice(0, 8) + "01";
  const [myTasks, activeProjects, openQuotes, leads, month] = await Promise.all([
    supabase.from("tasks").select("due_date").eq("org_id", ws.id).eq("assignee_id", profile.id).neq("status", "done"),
    can("projects.view") || can("projects.view_all") || can("projects.manage")
      ? supabase.from("projects").select("*", { count: "exact", head: true }).eq("org_id", ws.id).eq("status", "active") : Promise.resolve({ count: null }),
    can("orders.view") ? supabase.from("biz_documents").select("total").eq("org_id", ws.id).eq("kind", "quote").eq("status", "sent") : Promise.resolve({ data: null }),
    can("clients.view") ? supabase.from("contacts").select("*", { count: "exact", head: true }).eq("org_id", ws.id).eq("kind", "lead").eq("archived", false).in("lead_stage", ["new", "contacted", "proposal"]) : Promise.resolve({ count: null }),
    can("finance.view") ? supabase.rpc("finance_summary", { p_org: ws.id, p_from: monthStart, p_to: today }) : Promise.resolve({ data: null }),
  ]);
  const overdue = (myTasks.data ?? []).filter((x) => x.due_date && x.due_date < today).length;
  const monthRow = (month.data as { profit: number }[] | null)?.[0];
  const base = `/app/${ws.slug}`;
  const tiles = [
    { href: `${base}/tasks`, label: tb("tileTasks"), value: String(myTasks.data?.length ?? 0), note: overdue ? tb("tileOverdue", { n: overdue }) : null, bad: overdue > 0 },
    activeProjects.count != null && { href: `${base}/projects`, label: tb("tileProjects"), value: String(activeProjects.count) },
    leads.count != null && { href: `${base}/clients?kind=lead`, label: tb("tileLeads"), value: String(leads.count) },
    openQuotes.data && { href: `${base}/documents?kind=quote`, label: tb("tileQuotes"), value: shekelFmt(openQuotes.data.reduce((s, r) => s + r.total, 0), locale), note: tb("tileQuotesCount", { n: openQuotes.data.length }) },
    month.data && { href: `${base}/finance`, label: tb("tileMonth"), value: shekelFmt(Number(monthRow?.profit ?? 0), locale), bad: Number(monthRow?.profit ?? 0) < 0 },
  ].filter(Boolean) as { href: string; label: string; value: string; note?: string | null; bad?: boolean }[];
  const next =
    ws.vendor_status === "pending" ? { text: t("nextPending") } :
    ws.vendor_status === "approved" ? { text: t("nextApproved") } :
    (members ?? 0) <= 1 && can("members.manage") ? { text: t("nextInvite"), href: `/app/${ws.slug}/team` } :
    can("vendor.manage") ? { text: t("nextSell"), href: `/app/${ws.slug}/sell` } : null;

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="display text-[clamp(2.4rem,5vw,4rem)] text-tunnel">
        {profile.full_name ? t("hello", { name: profile.full_name.split(" ")[0] }) : t("helloAnon")}
      </h1>

      <dl className="mt-8 grid gap-x-12 gap-y-6 border-y-2 border-ink py-6 sm:grid-cols-2">
        <div>
          <dt className="text-sm text-ink-soft">{ws.name}</dt>
          <dd className="mt-1 text-2xl font-extrabold">{t("members", { count: members ?? 1 })}</dd>
        </div>
        <div>
          <dt className="text-sm text-ink-soft">{t("vendorStatus")}</dt>
          <dd className="mt-2"><StatusPill status={ws.vendor_status}>{tv(ws.vendor_status)}</StatusPill></dd>
        </div>
      </dl>

      <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {tiles.map((x, i) => (
          <li key={x.href} className={i === 0 ? "sm:col-span-2 lg:col-span-1" : ""}>
            <Link href={x.href} className={`group flex h-full flex-col justify-between gap-6 rounded-[var(--radius-panel)] p-5 transition-colors ${i === 0 ? "bg-tunnel text-paper hover:bg-tunnel-deep" : "bg-sheet ring-1 ring-line hover:ring-tunnel"}`}>
              <span className={`font-semibold ${i === 0 ? "text-paper/75" : "text-ink-soft"}`}>{x.label}</span>
              <span>
                <span className={`block text-4xl font-extrabold tabular-nums ${x.bad && i !== 0 ? "text-bad" : ""}`}>{x.value}</span>
                {x.note && <span className={`mt-1 block text-sm ${x.bad ? (i === 0 ? "font-bold text-[#ffd2cc]" : "font-bold text-bad") : i === 0 ? "text-paper/75" : "text-ink-soft"}`}>{x.note}</span>}
              </span>
            </Link>
          </li>
        ))}
      </ul>

      {next && (
        <section className="mt-10 grid gap-4 rounded-[var(--radius-panel)] bg-sheet p-7 ring-1 ring-line sm:flex sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-ink-soft">{t("nextTitle")}</h2>
            <p className="mt-1 text-xl font-bold">{next.text}</p>
          </div>
          {next.href && <Link href={next.href} className={buttonClass("primary")}>{t("nextTitle")}</Link>}
        </section>
      )}

      <div className="mt-12 grid gap-12 lg:grid-cols-[1.3fr_1fr]">
        <section aria-labelledby="planned">
          <h2 id="planned" className="text-2xl font-extrabold">{t("plannedTitle")}</h2>
          <p className="mt-2 max-w-[58ch] text-ink-soft">{t("plannedNote")}</p>
          <ul className="mt-5 flex flex-wrap gap-2">
            {planned.map((m) => (
              <li key={m} className="inline-flex h-9 items-center rounded-[var(--radius-chip)] border border-dashed border-ink-soft/40 px-4 text-sm text-ink-soft">{tp(m)}</li>
            ))}
          </ul>
        </section>
        {audit.data && (
          <section aria-labelledby="audit">
            <h2 id="audit" className="text-2xl font-extrabold">{t("auditTitle")}</h2>
            {audit.data.length === 0 ? <p className="mt-3 text-ink-soft">{t("auditEmpty")}</p> : (
              <ol className="mt-4 divide-y divide-line">
                {audit.data.map((a) => (
                  <li key={a.id} className="flex justify-between gap-4 py-2.5 text-sm">
                    <code className="font-semibold" dir="ltr">{a.action}</code>
                    <time className="text-ink-soft" dateTime={a.created_at}>{format.relativeTime(new Date(a.created_at))}</time>
                  </li>
                ))}
              </ol>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
