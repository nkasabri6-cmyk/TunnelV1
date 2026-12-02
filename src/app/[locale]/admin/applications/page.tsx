import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { SettingsForm, StatusPill } from "@/components/admin/application-forms";
import { hasApplications } from "@/lib/data/features";
import { getProfile, isStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

const TABS = ["open", "new", "in_review", "needs_info", "approved", "invited", "joined", "rejected", "suspended", "all"] as const;
const OPEN = ["new", "in_review", "needs_info", "approved", "invited"];

type Row = { id: string; business_name: string; contact_name: string; email: string; business_types: string[]; status: string; created_at: string; assignee: { full_name: string | null; email: string } | null };

/** Business Applications center: every business that asked to join, by status. */
export default async function Applications({ params, searchParams }: { params: Promise<{ locale: Locale }>; searchParams: Promise<{ s?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!(await hasApplications())) notFound();
  const profile = await getProfile();
  if (!isStaff(profile, ["admin", "support"])) notFound();
  const tab = (TABS as readonly string[]).includes((await searchParams).s ?? "") ? (await searchParams).s! : "open";
  const t = await getTranslations("applications");
  const tb = await getTranslations("businessTypes");
  const format = await getFormatter();
  const supabase = await createClient();
  const [{ data }, { data: counts }, { data: settings }] = await Promise.all([
    (() => {
      let q = supabase.from("business_applications").select("id, business_name, contact_name, email, business_types, status, created_at, assignee:profiles!business_applications_assignee_id_fkey(full_name, email)").order("created_at", { ascending: false }).limit(200);
      if (tab === "open") q = q.in("status", OPEN); else if (tab !== "all") q = q.eq("status", tab);
      return q;
    })(),
    supabase.from("business_applications").select("status"),
    supabase.from("onboarding_settings").select("invite_ttl_days, require_tax_id").maybeSingle(),
  ]);
  const by = new Map<string, number>();
  for (const r of counts ?? []) by.set(r.status, (by.get(r.status) ?? 0) + 1);
  const count = (k: string) => k === "all" ? (counts ?? []).length : k === "open" ? OPEN.reduce((a, s) => a + (by.get(s) ?? 0), 0) : by.get(k) ?? 0;
  const rows = (data ?? []) as unknown as Row[];
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="text-[clamp(1.8rem,4vw,2.4rem)] font-extrabold tracking-[-0.01em]">{t("title")}</h1>
      <p className="mt-1 text-ink-soft">{t("sub")}</p>
      <nav aria-label={t("title")} className="mt-6 flex gap-2 overflow-x-auto pb-1">
        {TABS.map((k) => (
          <Link key={k} href={`/admin/applications?s=${k}`} aria-current={tab === k ? "page" : undefined}
            className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ring-1 ${tab === k ? "bg-ink text-paper ring-ink" : "ring-line hover:ring-ink"}`}>
            {t(`tab_${k}`)} <span className="opacity-70">{count(k)}</span>
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? <p className="mt-8 rounded-[20px] bg-cream p-6 text-ink-soft">{t("empty")}</p> : (
        <ul className="mt-6 divide-y divide-line overflow-hidden rounded-[20px] bg-paper ring-1 ring-line">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/admin/applications/${r.id}`} className="grid gap-1 p-4 hover:bg-mist sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] sm:items-center sm:gap-4">
                <span className="min-w-0"><span className="block truncate font-bold">{r.business_name}</span><span className="block truncate text-sm text-ink-soft">{r.business_types.map((b) => tb(b)).join(" · ")}</span></span>
                <span className="min-w-0 text-sm"><span className="block truncate">{r.contact_name}</span><span className="block truncate text-ink-soft" dir="ltr">{r.email}</span></span>
                <span className="flex items-center gap-3 text-sm">
                  <span className="text-ink-soft">{format.dateTime(new Date(r.created_at), { dateStyle: "short" })}</span>
                  {r.assignee && <span className="truncate text-ink-soft">{r.assignee.full_name ?? r.assignee.email}</span>}
                  <StatusPill status={r.status} label={t(`st_${r.status}`)} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {isStaff(profile, ["admin"]) && settings && (
        <section className="mt-12 rounded-[20px] p-6 ring-1 ring-line">
          <h2 className="text-xl font-extrabold">{t("settingsTitle")}</h2>
          <p className="mb-4 mt-1 text-ink-soft">{t("settingsSub")}</p>
          <SettingsForm ttl={settings.invite_ttl_days} requireTax={settings.require_tax_id} />
        </section>
      )}
    </div>
  );
}

