import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { hasStoreComplete } from "@/lib/data/features";
import { requireStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Row = { org_id: string; name: string; slug: string; score: number; missing: string[]; published: number; availability: string; updated_at: string | null };

/** Super Admin store quality center: every live store, weakest first, with what each one is missing. */
export default async function StoreQuality({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireStaff(locale);
  if (!(await hasStoreComplete())) notFound();
  const [t, ts, format] = await Promise.all([getTranslations("storeAdmin"), getTranslations("store"), getFormatter()]);
  const supabase = await createClient();
  const { data } = await supabase.rpc("admin_store_quality");
  const rows = (data ?? []) as Row[];
  const avg = rows.length ? Math.round(rows.reduce((a, r) => a + r.score, 0) / rows.length) : 0;
  const tone = (s: number) => (s >= 80 ? "bg-ok" : s >= 60 ? "bg-accent" : "bg-bad");
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="display text-5xl text-tunnel">{t("storesTitle")}</h1>
      <p className="mt-2 max-w-[60ch] text-ink-soft">{t("storesSub")}</p>
      <dl className="mt-6 grid grid-cols-3 gap-3">
        <div className="rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line"><dt className="text-sm text-ink-soft">{t("storesN")}</dt><dd className="text-2xl font-extrabold">{rows.length}</dd></div>
        <div className="rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line"><dt className="text-sm text-ink-soft">{t("storesAvg")}</dt><dd className="text-2xl font-extrabold">{avg}/100</dd></div>
        <div className="rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line"><dt className="text-sm text-ink-soft">{t("storesLow")}</dt><dd className="text-2xl font-extrabold">{rows.filter((r) => r.score < 60).length}</dd></div>
      </dl>
      {rows.length === 0 ? <p className="mt-8 text-ink-soft">{t("storesNone")}</p> : (
        <ul className="mt-6 grid gap-2" data-testid="store-quality">
          {rows.map((r) => (
            <li key={r.org_id} className="grid gap-2 rounded-[var(--radius-panel)] bg-sheet p-4 ring-1 ring-line md:grid-cols-[minmax(0,14rem)_8rem_minmax(0,1fr)_auto] md:items-center" data-store={r.slug}>
              <span className="min-w-0"><b className="block truncate">{r.name}</b>
                <span className="text-xs text-ink-soft">{t("storesProducts")}: {r.published}{r.availability !== "open" ? ` · ${ts(`av_${r.availability}`)}` : ""}{r.updated_at ? ` · ${format.dateTime(new Date(r.updated_at), { dateStyle: "short" })}` : ""}</span></span>
              <span className="flex items-center gap-2"><span className="h-2 w-16 overflow-hidden rounded-full bg-mist"><span className={`block h-full ${tone(r.score)}`} style={{ width: `${r.score}%` }} /></span><b>{r.score}</b></span>
              <span className="text-sm text-ink-soft">{r.missing.length ? <>{t("storesMissing")}: {r.missing.map((m) => ts.has(`q_${m}`) ? ts(`q_${m}`) : m).join(" · ")}</> : "✓"}</span>
              <Link href={`/v/${r.slug}`} className="text-sm font-semibold text-tunnel underline">{t("storesView")}</Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
