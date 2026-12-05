import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { OpsForm } from "@/components/ops/ops-form";
import { decideApproval, requestApproval } from "@/lib/actions/ops";
import { hasOpsSuite } from "@/lib/data/features";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Req = { id: string; kind: string; title: string; details: string | null; amount: number | null; status: string; requested_by: string; decided_at: string | null;
  decision_note: string | null; created_at: string; requester: { full_name: string | null } | null; decider: { full_name: string | null } | null };
const field = "h-11 w-full rounded-[12px] border border-line bg-paper px-3";
const KINDS = ["expense", "discount", "quote", "purchase", "document", "time_off", "other"] as const;

/** Internal approvals: anyone in the business asks; owners and roles allowed to decide approve or reject with a reason. */
export default async function Approvals({ params, searchParams }: { params: Promise<{ locale: Locale; org: string }>; searchParams: Promise<{ s?: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { profile, ws, can } = await requireWorkspace(locale, org);
  if (!(await hasOpsSuite())) notFound();
  const t = await getTranslations("opsSuite");
  const format = await getFormatter();
  const decider = can("approvals.decide");
  const s = (await searchParams).s === "all" ? "all" : "pending";
  const supabase = await createClient();
  let q = supabase.from("approval_requests").select("id,kind,title,details,amount,status,requested_by,decided_at,decision_note,created_at,requester:profiles!approval_requests_requested_by_fkey(full_name),decider:profiles!approval_requests_decided_by_fkey(full_name)")
    .eq("org_id", ws.id).order("created_at", { ascending: false }).limit(100);
  if (s === "pending") q = q.eq("status", "pending");
  const { data } = await q;
  const rows = (data ?? []) as unknown as Req[];
  const shekel = (a: number) => format.number(a / 100, { style: "currency", currency: "ILS" });
  return (
    <div className="mx-auto max-w-4xl" data-testid="approvals">
      <h1 className="text-3xl font-extrabold">{t("approvalsTitle")}</h1>
      <p className="mt-2 max-w-[62ch] text-ink-soft">{decider ? t("approvalsLeadDecider") : t("approvalsLead")}</p>

      <details className="mt-6 rounded-[20px] p-5 ring-1 ring-line" open={rows.length === 0}>
        <summary className="cursor-pointer text-lg font-bold">{t("newRequest")}</summary>
        <div className="mt-4">
          <OpsForm action={requestApproval} submit={t("sendRequest")} testid="approval-form">
            <input type="hidden" name="org" value={ws.id} />
            <div className="grid gap-3 sm:grid-cols-[12rem_minmax(0,1fr)] [&>*]:min-w-0">
              <label className="grid gap-1 text-sm font-semibold">{t("kind")}
                <select name="kind" className={field}>{KINDS.map((k) => <option key={k} value={k}>{t(`k_${k}`)}</option>)}</select></label>
              <label className="grid gap-1 text-sm font-semibold">{t("what")}<input name="title" required minLength={2} maxLength={140} className={field} /></label>
            </div>
            <label className="grid gap-1 text-sm font-semibold">{t("amount")}<input name="amount" type="number" min={0} step="0.01" inputMode="decimal" dir="ltr" className={`${field} max-w-48`} /></label>
            <label className="grid gap-1 text-sm font-semibold">{t("details")}<textarea name="details" rows={3} maxLength={2000} className="rounded-[12px] border border-line bg-paper px-3 py-2" /></label>
          </OpsForm>
        </div>
      </details>

      <nav className="mt-8 flex gap-2" aria-label={t("filter")}>
        {(["pending", "all"] as const).map((k) => (
          <a key={k} href={`?s=${k}`} aria-current={s === k ? "page" : undefined} className={`inline-flex h-10 items-center rounded-full px-4 font-semibold ${s === k ? "bg-ink text-paper" : "ring-1 ring-line"}`}>{t(`f_${k}`)}</a>
        ))}
      </nav>
      {rows.length === 0 ? <p className="mt-6 text-ink-soft" role="status">{s === "pending" ? t("noneWaiting") : t("none")}</p> : (
        <ul className="mt-4 grid gap-3">
          {rows.map((r) => (
            <li key={r.id} className="rounded-[20px] p-5 ring-1 ring-line" data-approval={r.title} data-status={r.status}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm text-ink-soft">{t(`k_${r.kind}`)} · {r.requester?.full_name} · {format.dateTime(new Date(r.created_at), { day: "numeric", month: "short" })}</p>
                  <h2 className="mt-1 text-lg font-bold">{r.title}</h2>
                  {r.amount !== null && <p className="font-semibold" dir="ltr">{shekel(r.amount)}</p>}
                  {r.details && <p className="mt-1 whitespace-pre-line text-ink-soft">{r.details}</p>}
                </div>
                <span className={`rounded-full px-3 py-1 text-sm font-bold ${r.status === "approved" ? "bg-ok/10 text-ok" : r.status === "rejected" ? "bg-wine-tint text-wine" : "bg-mist"}`}>{t(`s_${r.status}`)}</span>
              </div>
              {r.status !== "pending" && r.decided_at && <p className="mt-2 text-sm text-ink-soft">{t("decidedBy", { name: r.decider?.full_name ?? "", date: format.dateTime(new Date(r.decided_at), { day: "numeric", month: "short" }) })}{r.decision_note ? ` — ${r.decision_note}` : ""}</p>}
              {r.status === "pending" && decider && (
                <div className="mt-4 grid gap-3 sm:grid-cols-2 [&>*]:min-w-0">
                  <OpsForm action={decideApproval} submit={t("approve")}>
                    <input type="hidden" name="id" value={r.id} /><input type="hidden" name="decision" value="approved" />
                    <input name="note" maxLength={1000} placeholder={t("noteOptional")} aria-label={t("noteOptional")} className={field} />
                  </OpsForm>
                  <OpsForm action={decideApproval} submit={t("reject")} variant="quiet">
                    <input type="hidden" name="id" value={r.id} /><input type="hidden" name="decision" value="rejected" />
                    <input name="note" maxLength={1000} placeholder={t("reasonRequired")} aria-label={t("reasonRequired")} className={field} />
                  </OpsForm>
                </div>
              )}
              {r.status === "pending" && r.requested_by === profile.id && (
                <div className="mt-3"><OpsForm action={decideApproval} submit={t("cancelRequest")} variant="quiet"><input type="hidden" name="id" value={r.id} /><input type="hidden" name="decision" value="cancel" /></OpsForm></div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
