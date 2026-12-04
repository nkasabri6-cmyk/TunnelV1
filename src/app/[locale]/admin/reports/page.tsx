import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { TrustForm } from "@/components/trust/trust-form";
import { resolveReport } from "@/lib/actions/trust";
import { hasTrust } from "@/lib/data/features";
import { createClient } from "@/lib/supabase/server";

type Row = { id: string; kind: string; target_id: string; reason: string; note: string | null; status: string; resolution_note: string | null;
  created_at: string; resolved_at: string | null; reporter_name: string | null; label: string | null; org_id: string | null; org_name: string | null; hidden: boolean | null; open_reports: number };
const TABS = ["open", "actioned", "dismissed"] as const;

/** Moderation queue: reports from people about work, comments, reviews, products, businesses and conversations. */
export default async function AdminReports({ params, searchParams }: { params: Promise<{ locale: Locale }>; searchParams: Promise<{ s?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!(await hasTrust())) notFound();
  const tab = (TABS as readonly string[]).includes((await searchParams).s ?? "") ? (await searchParams).s! : "open";
  const supabase = await createClient();
  const { data } = await supabase.rpc("admin_reports", { p_status: tab, p_limit: 200 });
  const rows = (data ?? []) as Row[];
  const t = await getTranslations("trust");
  const format = await getFormatter();
  const link = (r: Row) => (r.kind === "work" ? `/work/${r.target_id}` : null);
  const canHide = (k: string) => ["work", "comment", "review", "offering"].includes(k);
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="text-4xl font-extrabold [overflow-wrap:anywhere] sm:text-5xl">{t("adminTitle")}</h1>
      <p className="mt-2 max-w-[65ch] text-ink-soft">{t("adminLead")}</p>
      <nav className="mt-6 flex flex-wrap gap-2" aria-label={t("adminTitle")}>
        {TABS.map((s) => <Link key={s} href={`/admin/reports?s=${s}`} aria-current={s === tab ? "page" : undefined}
          className={`rounded-full px-4 py-1.5 text-sm font-semibold ${s === tab ? "bg-ink text-paper" : "ring-1 ring-line"}`}>{t(`tab_${s}`)}</Link>)}
      </nav>
      {rows.length === 0 && <p className="mt-6 text-ink-soft">{t("empty")}</p>}
      <ul className="mt-6 grid gap-4" data-testid="reports">
        {rows.map((r) => (
          <li key={r.id} data-report-id={r.id} data-kind={r.kind} className="grid gap-3 rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line md:grid-cols-[minmax(0,1fr)_18rem] [&>*]:min-w-0">
            <div>
              <p className="flex flex-wrap items-center gap-2 text-sm">
                <span className="rounded-full bg-mist px-2.5 py-0.5 font-bold">{t(`k_${r.kind}`)}</span>
                <span className="rounded-full bg-wine/10 px-2.5 py-0.5 font-semibold text-wine">{t(`r_${r.reason}`)}</span>
                {r.open_reports > 1 && <span className="font-semibold">{t("openCount", { n: r.open_reports })}</span>}
                {r.hidden && <span className="text-ink-soft">{t("alreadyHidden")}</span>}
              </p>
              <p className="mt-2 font-bold [overflow-wrap:anywhere]" dir="auto">
                {link(r) ? <Link href={link(r)!} className="hover:underline">{r.label ?? "—"}</Link> : (r.label ?? t("gone"))}
              </p>
              {r.org_name && <p className="text-sm text-ink-soft">{t("business")}: {r.org_id ? <Link href={`/admin/businesses/${r.org_id}`} className="underline">{r.org_name}</Link> : r.org_name}</p>}
              {r.note && <p className="mt-2 whitespace-pre-line text-sm" dir="auto">“{r.note}”</p>}
              <p className="mt-2 text-xs text-ink-soft">{t("by", { name: r.reporter_name ?? "—" })} · {format.dateTime(new Date(r.created_at), { dateStyle: "medium", timeStyle: "short" })}</p>
              {r.resolution_note && <p className="mt-2 border-s-2 border-tunnel ps-3 text-sm">{r.resolution_note}</p>}
            </div>
            {r.status === "open" && (
              <div className="grid content-start gap-2">
                {canHide(r.kind) && (
                  <TrustForm action={resolveReport} submit={t("hide")} variant="primary" className="grid gap-2">
                    <input type="hidden" name="id" value={r.id} /><input type="hidden" name="action" value="hide" />
                    <input name="note" maxLength={1000} aria-label={t("decisionNote")} placeholder={t("decisionNote")} className="h-10 rounded-[var(--radius-field)] border border-line bg-paper px-3" />
                  </TrustForm>
                )}
                {!canHide(r.kind) && <p className="text-sm text-ink-soft">{t(r.kind === "business" ? "businessHint" : "conversationHint")}</p>}
                <TrustForm action={resolveReport} submit={t("dismiss")} variant="quiet">
                  <input type="hidden" name="id" value={r.id} /><input type="hidden" name="action" value="dismiss" />
                </TrustForm>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
