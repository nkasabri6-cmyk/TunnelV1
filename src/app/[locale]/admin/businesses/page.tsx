import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { SAForm } from "@/components/admin/sa-form";
import { TextField } from "@/components/ui/field";
import { logAccess, setOrgStatus } from "@/lib/actions/super-admin";
import { hasSuperAdmin } from "@/lib/data/features";
import { requireStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type O = { id: string; slug: string; name: string; business_types: string[]; status: string; vendor_status: string; created_at: string; members: number; sales: number; purchases: number };

export default async function AdminBusinesses({ params, searchParams }: { params: Promise<{ locale: Locale }>; searchParams: Promise<{ q?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const me = await requireStaff(locale, ["admin", "support", "finance"]);
  if (!(await hasSuperAdmin())) notFound();
  const [t, tb, format] = await Promise.all([getTranslations("sadmin"), getTranslations("businessTypes"), getFormatter()]);
  const q = ((await searchParams).q ?? "").slice(0, 80);
  const supabase = await createClient();
  const rows = ((await supabase.rpc("admin_orgs", { p_q: q || null, p_limit: 200 })).data ?? []) as O[];
  const canSuspend = ["super_admin", "admin"].includes(me.platform_role);
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="display text-5xl">{t("businessesTitle")}</h1>
      <p className="mt-3 max-w-[70ch] text-ink-soft">{t("businessesIntro")}</p>
      <form className="mt-6 flex gap-2" role="search">
        <input name="q" defaultValue={q} placeholder={t("searchBusinesses")} aria-label={t("searchBusinesses")} className="h-11 min-w-0 flex-1 rounded-[var(--radius-field)] border border-line bg-sheet px-3" />
        <button className="h-11 rounded-full bg-tunnel px-5 font-semibold text-paper">{t("search")}</button>
      </form>
      <ul className="mt-6 grid gap-3" data-testid="businesses">
        {rows.map((o) => (
          <li key={o.id} className={`rounded-[var(--radius-panel)] bg-sheet p-4 ring-1 ring-line ${o.status === "suspended" ? "ring-bad/50" : ""}`} data-org={o.slug}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-bold">{o.name} <span dir="ltr" className="text-sm font-normal text-ink-soft">/{o.slug}</span></p>
                <p className="text-sm text-ink-soft">{o.business_types.map((b) => tb(b)).join(" · ")}</p>
                <p className="text-sm text-ink-soft">{t("orgCounts", { m: Number(o.members), s: Number(o.sales), p: Number(o.purchases) })} · {format.dateTime(new Date(o.created_at), { dateStyle: "medium" })}</p>
              </div>
              <span className="flex flex-wrap gap-1.5">
                <span className={`rounded-full px-2.5 py-0.5 text-sm font-semibold ${o.status === "suspended" ? "bg-bad/10 text-bad" : "bg-ok/10 text-ok"}`}>{t(`os_${o.status}`)}</span>
                {o.vendor_status !== "none" && <span className="rounded-full bg-ink/5 px-2.5 py-0.5 text-sm">{t(`vs_${o.vendor_status}`)}</span>}
              </span>
            </div>
            <div className="mt-3 grid gap-3 lg:grid-cols-2 [&>*]:min-w-0">
              <details className="rounded-[14px] bg-paper p-3 ring-1 ring-line"><summary className="cursor-pointer text-sm font-semibold">{t("openDetails")}</summary>
                <SAForm action={logAccess} submit={t("openWithReason")} className="mt-2 grid gap-2" testId={`access-${o.slug}`}>
                  <input type="hidden" name="entity" value="organization" /><input type="hidden" name="id" value={o.id} /><input type="hidden" name="org" value={o.id} />
                  <TextField id={`reason-${o.id}`} name="reason" label={t("accessReason")} required minLength={5} maxLength={300} />
                </SAForm>
              </details>
              {canSuspend && (o.status === "active" ? (
                <SAForm action={setOrgStatus} submit={t("suspendBusiness")} variant="danger" className="flex flex-wrap items-end gap-2" testId={`suspend-org-${o.slug}`}>
                  <input type="hidden" name="org" value={o.id} /><input type="hidden" name="status" value="suspended" />
                  <input name="reason" required minLength={3} maxLength={300} placeholder={t("reason")} aria-label={t("reason")} className="h-9 w-56 min-w-0 rounded-[var(--radius-field)] border border-line bg-paper px-2 text-sm" />
                </SAForm>
              ) : (
                <SAForm action={setOrgStatus} submit={t("restore")} variant="quiet" className="flex items-end gap-2"><input type="hidden" name="org" value={o.id} /><input type="hidden" name="status" value="active" /></SAForm>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
