import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { OpsForm } from "@/components/ops/ops-form";
import { deleteRight, saveRight } from "@/lib/actions/ops";
import { hasOpsSuite } from "@/lib/data/features";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Right = { id: string; title: string; media_kind: string; source: string; licensor: string | null; license: string | null; usage_scope: string | null;
  territories: string | null; starts_on: string | null; expires_on: string | null; reference_url: string | null; notes: string | null };
const field = "h-11 w-full rounded-[12px] border border-line bg-paper px-3";
const KINDS = ["image", "video", "music", "font", "text", "design", "other"] as const;
const SOURCES = ["own", "client", "stock", "licensed", "creator", "ai"] as const;

/** Usage rights: which photos, videos, music, fonts and texts the business may use, from whom, where and until when. */
export default async function Rights({ params }: { params: Promise<{ locale: Locale; org: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  if (!(await hasOpsSuite())) notFound();
  const t = await getTranslations("opsSuite");
  const format = await getFormatter();
  const edit = can("brand.manage") || can("projects.manage");
  const supabase = await createClient();
  const { data } = await supabase.from("media_rights").select("*").eq("org_id", ws.id).order("expires_on", { ascending: true, nullsFirst: false });
  const rows = (data ?? []) as Right[];
  const today = new Date().toISOString().slice(0, 10);
  const soon = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  const state = (r: Right) => !r.expires_on ? "open" : r.expires_on < today ? "expired" : r.expires_on <= soon ? "soon" : "valid";
  const d = (x: string) => format.dateTime(new Date(x + "T12:00:00"), { day: "numeric", month: "short", year: "numeric" });
  return (
    <div className="mx-auto max-w-5xl" data-testid="rights">
      <h1 className="text-3xl font-extrabold">{t("rightsTitle")}</h1>
      <p className="mt-2 max-w-[62ch] text-ink-soft">{t("rightsLead")}</p>
      <div className="mt-4 flex flex-wrap gap-2 text-sm font-semibold">
        {(["expired", "soon", "valid", "open"] as const).map((k) => <span key={k} className="rounded-full px-3 py-1 ring-1 ring-line" data-count={k}>{t(`rs_${k}`)}: {rows.filter((r) => state(r) === k).length}</span>)}
      </div>
      {edit && (
        <details className="mt-6 rounded-[20px] p-5 ring-1 ring-line" open={rows.length === 0}>
          <summary className="cursor-pointer text-lg font-bold">{t("addRight")}</summary>
          <div className="mt-4">
            <OpsForm action={saveRight} submit={t("save")} testid="right-form">
              <input type="hidden" name="org" value={ws.id} />
              <div className="grid gap-3 sm:grid-cols-3 [&>*]:min-w-0">
                <label className="grid gap-1 text-sm font-semibold sm:col-span-3">{t("rTitle")}<input name="title" required minLength={2} maxLength={140} className={field} /></label>
                <label className="grid gap-1 text-sm font-semibold">{t("rKind")}<select name="media_kind" className={field}>{KINDS.map((k) => <option key={k} value={k}>{t(`mk_${k}`)}</option>)}</select></label>
                <label className="grid gap-1 text-sm font-semibold">{t("rSource")}<select name="source" className={field}>{SOURCES.map((k) => <option key={k} value={k}>{t(`src_${k}`)}</option>)}</select></label>
                <label className="grid gap-1 text-sm font-semibold">{t("rLicensor")}<input name="licensor" maxLength={140} className={field} /></label>
                <label className="grid gap-1 text-sm font-semibold">{t("rLicense")}<input name="license" maxLength={300} className={field} /></label>
                <label className="grid gap-1 text-sm font-semibold">{t("rStarts")}<input name="starts_on" type="date" className={field} /></label>
                <label className="grid gap-1 text-sm font-semibold">{t("rExpires")}<input name="expires_on" type="date" className={field} /></label>
                <label className="grid gap-1 text-sm font-semibold sm:col-span-2">{t("rScope")}<input name="usage_scope" maxLength={500} placeholder={t("rScopeHint")} className={field} /></label>
                <label className="grid gap-1 text-sm font-semibold">{t("rTerritories")}<input name="territories" maxLength={140} className={field} /></label>
                <label className="grid gap-1 text-sm font-semibold sm:col-span-3">{t("rUrl")}<input name="reference_url" type="url" dir="ltr" placeholder="https://" className={field} /></label>
              </div>
            </OpsForm>
          </div>
        </details>
      )}
      {rows.length === 0 ? <p className="mt-6 text-ink-soft" role="status">{t("rightsNone")}</p> : (
        <ul className="mt-6 grid gap-3">
          {rows.map((r) => {
            const st = state(r);
            return (
              <li key={r.id} className="rounded-[20px] p-5 ring-1 ring-line" data-right={r.title} data-state={st}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="text-lg font-bold">{r.title}</h2>
                    <p className="text-sm text-ink-soft">{t(`mk_${r.media_kind}`)} · {t(`src_${r.source}`)}{r.licensor ? ` · ${r.licensor}` : ""}{r.license ? ` · ${r.license}` : ""}</p>
                    {r.usage_scope && <p className="mt-1">{r.usage_scope}{r.territories ? ` · ${r.territories}` : ""}</p>}
                    {r.reference_url && <a href={r.reference_url} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-tunnel underline-offset-4 hover:underline" dir="ltr">{t("rDoc")}</a>}
                  </div>
                  <span className={`rounded-full px-3 py-1 text-sm font-bold ${st === "expired" ? "bg-wine-tint text-wine" : st === "soon" ? "bg-[#fff3cd] text-[#6b4e00]" : st === "valid" ? "bg-ok/10 text-ok" : "bg-mist"}`}>
                    {st === "open" ? t("rs_open") : `${t(`rs_${st}`)} · ${d(r.expires_on!)}`}
                  </span>
                </div>
                {edit && <div className="mt-3"><OpsForm action={deleteRight} submit={t("delete")} variant="quiet"><input type="hidden" name="id" value={r.id} /></OpsForm></div>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
