import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { StatusPill } from "@/components/ui/notice";
import { TICKET_TONE, type Ticket } from "@/components/social/ticket-thread";
import { getProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

const FILTERS = ["active", "open", "waiting_customer", "resolved", "closed", "all"] as const;

export default async function AdminSupport({ params, searchParams }: { params: Promise<{ locale: Locale }>; searchParams: Promise<{ status?: string; mine?: string; esc?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const filter = (FILTERS as readonly string[]).includes(sp.status ?? "") ? sp.status! : "active";
  const me = await getProfile();
  const supabase = await createClient();
  let q = supabase.from("support_tickets").select("*").order("updated_at", { ascending: false }).limit(300);
  if (filter === "active") q = q.in("status", ["open", "waiting_customer"]);
  else if (filter !== "all") q = q.eq("status", filter);
  if (sp.mine === "1" && me) q = q.eq("assigned_to", me.id);
  const { data: quality, error: qErr } = await supabase.rpc("support_quality", { p_days: 90 });
  const m50 = !qErr;
  if (m50 && sp.esc === "1") q = q.not("escalated_at", "is", null);
  const { data } = await q;
  const rows = (data ?? []) as Ticket[];
  const orgIds = [...new Set(rows.map((r) => r.org_id).filter(Boolean))] as string[];
  const { data: names } = orgIds.length ? await supabase.rpc("org_display_names", { p_ids: orgIds }) : { data: [] };
  const name = new Map(((names ?? []) as { id: string; name: string }[]).map((n) => [n.id, n.name]));
  const t = await getTranslations("social");
  const tp = await getTranslations("supportPlus");
  const qa = (quality ?? {}) as { rated?: number; avg?: number | null; escalated_open?: number };
  const format = await getFormatter();
  const chip = (on: boolean) => `rounded-full px-3.5 py-1.5 text-sm font-semibold ${on ? "bg-ink text-paper" : "ring-1 ring-line hover:bg-ink/5"}`;
  const label = (f: string) => f === "all" ? t("filterAll") : f === "active" ? `${t("st_open")} + ${t("stStaff_waiting_customer")}` : f === "waiting_customer" ? t("stStaff_waiting_customer") : t(`st_${f}`);

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="display text-5xl">{t("allTickets")}</h1>
      <nav className="mt-6 flex flex-wrap gap-2" aria-label={t("allTickets")}>
        {FILTERS.map((f) => <Link key={f} href={`/admin/support?status=${f}`} className={chip(filter === f && sp.mine !== "1")} aria-current={filter === f ? "page" : undefined}>{label(f)}</Link>)}
        <Link href={`/admin/support?status=${filter}&mine=1`} className={chip(sp.mine === "1")}>{t("mineFilter")}</Link>
        {m50 && <Link href={`/admin/support?status=${filter}&esc=1`} className={chip(sp.esc === "1")}>{tp("escalatedFilter", { n: qa.escalated_open ?? 0 })}</Link>}
      </nav>
      {m50 && <p className="mt-3 text-sm text-ink-soft" data-testid="support-quality">{qa.rated ? tp("quality", { avg: Number(qa.avg).toFixed(1), n: qa.rated }) : tp("qualityNone")}</p>}
      {rows.length === 0 ? <p className="mt-8 text-ink-soft">{t("noTickets")}</p> : (
        <ul className="mt-6 divide-y divide-line border-y border-line">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/admin/support/${r.id}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-4 hover:text-tunnel">
                <span className="min-w-0 truncate font-semibold">
                  {r.escalated_at && <span className="me-2 rounded-full bg-bad px-2 py-0.5 text-xs font-bold text-paper">{tp("escalatedBadge")}</span>}
                  {(r.priority === "high" || r.priority === "urgent") && <span className="me-2 rounded-full bg-bad/10 px-2 py-0.5 text-xs font-bold text-bad">{t(`pr_${r.priority}`)}</span>}
                  {r.subject}
                </span>
                <span className="justify-self-end"><StatusPill status={TICKET_TONE[r.status]}>{r.status === "waiting_customer" ? t("stStaff_waiting_customer") : t(`st_${r.status}`)}</StatusPill></span>
                <span className="text-sm text-ink-soft">#{r.number} · {t(`cat_${r.category}`)} · {r.org_id ? name.get(r.org_id) : "—"} · {format.relativeTime(new Date(r.updated_at))}</span>
                <span className="text-sm text-ink-soft">{r.assigned_to ? (r.assigned_to === me?.id ? t("you") : t("staff")) : t("unassigned")}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
