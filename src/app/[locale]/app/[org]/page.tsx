import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { buttonClass } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/notice";
import { PLANNED_MODULES } from "@/lib/domain/modules";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export default async function Overview({ params }: { params: Promise<{ locale: Locale; org: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { profile, ws, can } = await requireWorkspace(locale, org);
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

  const planned = [...new Set(ws.business_types.flatMap((b) => PLANNED_MODULES[b] ?? []))];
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
