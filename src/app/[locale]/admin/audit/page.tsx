import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { hasSuperAdmin } from "@/lib/data/features";
import { requireStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type A = { id: number; created_at: string; action: string; entity: string; entity_id: string | null; data: Record<string, unknown>; actor_email: string | null; actor_name: string | null; org_name: string | null };
const FILTERS = ["staff.", "user.", "org.", "category.", "terms.", "payment", "social.", "integration"];

/** The security and actions log: who did what, when, and why (for staff access). */
export default async function AdminAudit({ params, searchParams }: { params: Promise<{ locale: Locale }>; searchParams: Promise<{ a?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireStaff(locale, ["admin"]);
  if (!(await hasSuperAdmin())) notFound();
  const [t, format] = await Promise.all([getTranslations("sadmin"), getFormatter()]);
  const a = FILTERS.includes((await searchParams).a ?? "") ? (await searchParams).a! : null;
  const supabase = await createClient();
  const rows = ((await supabase.rpc("admin_audit", { p_action: a, p_limit: 300 })).data ?? []) as A[];
  const tab = (on: boolean) => `inline-flex h-9 shrink-0 items-center rounded-full px-3 text-sm font-semibold ${on ? "bg-tunnel text-paper" : "bg-sheet ring-1 ring-line"}`;
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="display text-5xl">{t("auditTitle")}</h1>
      <p className="mt-3 max-w-[70ch] text-ink-soft">{t("auditIntro")}</p>
      <nav className="mt-5 flex gap-1 overflow-x-auto pb-1"><Link href="/admin/audit" className={tab(!a)}>{t("all")}</Link>{FILTERS.map((f) => <Link key={f} href={`/admin/audit?a=${f}`} className={tab(a === f)} dir="ltr">{f}</Link>)}</nav>
      <ul className="mt-6 divide-y divide-line border-y border-line text-sm" data-testid="audit">
        {rows.map((r) => (
          <li key={r.id} className="grid gap-0.5 py-3 sm:grid-cols-[10rem_1fr]" data-action={r.action}>
            <span className="text-ink-soft">{format.dateTime(new Date(r.created_at), { dateStyle: "short", timeStyle: "short" })}</span>
            <span><b dir="ltr">{r.action}</b> · {r.actor_name ?? r.actor_email ?? "TUNNEL"}{r.org_name ? ` · ${r.org_name}` : ""}
              {typeof r.data?.reason === "string" && <span className="block text-ink-soft">{t("reasonIs", { reason: r.data.reason })}</span>}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
