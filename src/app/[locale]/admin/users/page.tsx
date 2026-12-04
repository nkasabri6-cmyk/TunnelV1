import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { SAForm } from "@/components/admin/sa-form";
import { setRole, suspendUser } from "@/lib/actions/super-admin";
import { hasSuperAdmin } from "@/lib/data/features";
import { requireStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type U = { id: string; email: string; full_name: string | null; platform_role: string; created_at: string; suspended_at: string | null; suspended_reason: string | null; workspaces: number; orders: number };
const ROLES = ["none", "super_admin", "admin", "support", "finance", "moderator"];

/** People: customers, business owners and TUNNEL staff. Admins suspend; super admins set staff roles. */
export default async function AdminUsers({ params, searchParams }: { params: Promise<{ locale: Locale }>; searchParams: Promise<{ q?: string; staff?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const me = await requireStaff(locale, ["admin", "support"]);
  if (!(await hasSuperAdmin())) notFound();
  const t = await getTranslations("sadmin");
  const format = await getFormatter();
  const sp = await searchParams;
  const q = (sp.q ?? "").slice(0, 80);
  const staffOnly = sp.staff === "1";
  const supabase = await createClient();
  const rows = ((await supabase.rpc("admin_users", { p_q: q || null, p_staff_only: staffOnly, p_limit: 200 })).data ?? []) as U[];
  const isSuper = me.platform_role === "super_admin";
  const canSuspend = ["super_admin", "admin"].includes(me.platform_role);
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="display text-5xl">{staffOnly ? t("staffTitle") : t("usersTitle")}</h1>
      <p className="mt-3 max-w-[70ch] text-ink-soft">{staffOnly ? t("staffIntro") : t("usersIntro")}</p>
      <form className="mt-6 flex flex-wrap items-center gap-2" role="search">
        <input name="q" defaultValue={q} placeholder={t("searchPeople")} aria-label={t("searchPeople")} className="h-11 min-w-0 flex-1 rounded-[var(--radius-field)] border border-line bg-sheet px-3" />
        <label className="flex items-center gap-2 px-2 text-sm"><input type="checkbox" name="staff" value="1" defaultChecked={staffOnly} className="size-4 accent-tunnel" />{t("staffOnly")}</label>
        <button className="h-11 rounded-full bg-tunnel px-5 font-semibold text-paper">{t("search")}</button>
      </form>
      <p className="mt-3 text-sm text-ink-soft">{t("shown", { n: rows.length })}</p>
      <ul className="mt-4 grid gap-3" data-testid="people">
        {rows.map((u) => (
          <li key={u.id} className={`rounded-[var(--radius-panel)] bg-sheet p-4 ring-1 ring-line ${u.suspended_at ? "ring-bad/50" : ""}`} data-person={u.email}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-bold">{u.full_name || "—"} <span dir="ltr" className="ms-1 text-sm font-normal text-ink-soft">{u.email}</span></p>
                <p className="text-sm text-ink-soft">{t("joined", { date: format.dateTime(new Date(u.created_at), { dateStyle: "medium" }) })} · {t("counts", { w: Number(u.workspaces), o: Number(u.orders) })}</p>
                {u.suspended_at && <p className="mt-1 text-sm font-semibold text-bad" data-suspended>{t("suspendedSince", { date: format.dateTime(new Date(u.suspended_at), { dateStyle: "medium" }) })}{u.suspended_reason ? ` · ${u.suspended_reason}` : ""}</p>}
              </div>
              <span className={`rounded-full px-2.5 py-0.5 text-sm font-semibold ${u.platform_role === "none" ? "bg-ink/5" : "bg-sky text-tunnel"}`}>{t(`role_${u.platform_role}`)}</span>
            </div>
            {u.id !== me.id && (isSuper || canSuspend) && (
              <div className="mt-3 flex flex-wrap items-end gap-4">
                {isSuper && (
                  <SAForm action={setRole} submit={t("saveRole")} className="flex flex-wrap items-end gap-2" testId={`role-${u.email}`}>
                    <input type="hidden" name="user" value={u.id} />
                    <select name="role" defaultValue={u.platform_role} aria-label={t("role")} className="h-9 rounded-[var(--radius-field)] border border-line bg-paper px-2 text-sm">
                      {ROLES.map((r) => <option key={r} value={r}>{t(`role_${r}`)}</option>)}
                    </select>
                  </SAForm>
                )}
                {canSuspend && (u.platform_role === "none" || isSuper) && (u.suspended_at ? (
                  <SAForm action={suspendUser} submit={t("restore")} variant="quiet" className="flex items-end gap-2"><input type="hidden" name="user" value={u.id} /><input type="hidden" name="suspend" value="false" /></SAForm>
                ) : (
                  <SAForm action={suspendUser} submit={t("suspend")} variant="danger" className="flex flex-wrap items-end gap-2" testId={`suspend-${u.email}`}>
                    <input type="hidden" name="user" value={u.id} /><input type="hidden" name="suspend" value="true" />
                    <input name="reason" required minLength={3} maxLength={300} placeholder={t("reason")} aria-label={t("reason")} className="h-9 w-56 min-w-0 rounded-[var(--radius-field)] border border-line bg-paper px-2 text-sm" />
                  </SAForm>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
