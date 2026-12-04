import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { SAForm } from "@/components/admin/sa-form";
import { TextField } from "@/components/ui/field";
import { logAccess } from "@/lib/actions/super-admin";
import { hasSuperAdmin } from "@/lib/data/features";
import { shekel } from "@/lib/domain/pricing";
import { requireStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type M = { full_name: string | null; email: string; role_key: string; joined: string; suspended: boolean };
type A = { id: number; created_at: string; action: string; actor_name: string | null; actor_email: string | null; data: Record<string, unknown> };

/** A business seen by staff — only after a reason was logged (valid for an hour). */
export default async function AdminBusiness({ params }: { params: Promise<{ locale: Locale; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const me = await requireStaff(locale, ["admin", "support", "finance"]);
  if (!(await hasSuperAdmin()) || !/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [t, format] = await Promise.all([getTranslations("sadmin"), getFormatter()]);
  const supabase = await createClient();
  const { data: org } = await supabase.from("organizations").select("id,name,slug,status,vendor_status,business_types,created_at").eq("id", id).maybeSingle();
  if (!org) notFound();
  const { data: recent } = await supabase.rpc("staff_recent_access", { p_entity: "organization", p_id: id });
  if (!recent) {
    return (
      <div className="mx-auto max-w-xl">
        <h1 className="display text-4xl">{org.name}</h1>
        <p className="mt-3 text-ink-soft">{t("accessGate")}</p>
        <SAForm action={logAccess} submit={t("openWithReason")} className="mt-6 grid gap-3" testId="access-gate">
          <input type="hidden" name="entity" value="organization" /><input type="hidden" name="id" value={id} /><input type="hidden" name="org" value={id} />
          <TextField name="reason" label={t("accessReason")} required minLength={5} maxLength={300} />
        </SAForm>
      </div>
    );
  }
  const [members, sales, audit] = await Promise.all([
    supabase.rpc("admin_org_members", { p_org: id }),
    supabase.from("orders").select("id,number,status,total,created_at").or(`vendor_org_id.eq.${id},buyer_org_id.eq.${id}`).order("created_at", { ascending: false }).limit(30),
    ["super_admin", "admin"].includes(me.platform_role) ? supabase.rpc("admin_audit", { p_org: id, p_limit: 30 }) : Promise.resolve({ data: [] }),
  ]);
  const day = (d: string) => format.dateTime(new Date(d), { dateStyle: "medium" });
  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/admin/businesses" className="text-sm font-semibold text-tunnel hover:underline">{t("backToBusinesses")}</Link>
      <h1 className="display mt-3 text-5xl">{org.name}</h1>
      <p className="mt-2 text-sm text-ink-soft" data-testid="access-logged">{t("accessLogged", { date: format.dateTime(new Date(recent as string), { timeStyle: "short" }) })}</p>
      <div className="mt-8 grid gap-10 lg:grid-cols-2 [&>*]:min-w-0">
        <section>
          <h2 className="text-xl font-extrabold">{t("members")}</h2>
          <ul className="mt-3 divide-y divide-line border-y border-line text-sm" data-testid="members">
            {((members.data ?? []) as M[]).map((m) => (
              <li key={m.email} className="flex flex-wrap justify-between gap-2 py-2.5"><span>{m.full_name ?? "—"} <span dir="ltr" className="text-ink-soft">{m.email}</span></span>
                <span>{m.role_key}{m.suspended ? ` · ${t("suspendedShort")}` : ""}</span></li>
            ))}
          </ul>
        </section>
        <section>
          <h2 className="text-xl font-extrabold">{t("recentOrders")}</h2>
          <ul className="mt-3 divide-y divide-line border-y border-line text-sm">
            {(sales.data ?? []).map((o) => (
              <li key={o.id} className="flex flex-wrap justify-between gap-2 py-2.5"><Link href={`/admin/orders/${o.id}`} className="font-semibold text-tunnel hover:underline" dir="ltr">{o.number}</Link>
                <span>{day(o.created_at)} · <span dir="ltr">{shekel(o.total, locale)}</span></span></li>
            ))}
          </ul>
        </section>
      </div>
      {(audit.data ?? []).length > 0 && (
        <section className="mt-10">
          <h2 className="text-xl font-extrabold">{t("auditTitle")}</h2>
          <ul className="mt-3 divide-y divide-line border-y border-line text-sm">
            {((audit.data ?? []) as A[]).map((a) => <li key={a.id} className="py-2">{format.dateTime(new Date(a.created_at), { dateStyle: "short", timeStyle: "short" })} · <b>{a.action}</b> · {a.actor_name ?? a.actor_email ?? "TUNNEL"}{typeof a.data?.reason === "string" ? ` · ${a.data.reason}` : ""}</li>)}
          </ul>
        </section>
      )}
    </div>
  );
}
