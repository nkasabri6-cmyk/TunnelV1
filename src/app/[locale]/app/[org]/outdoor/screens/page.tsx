import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { OutdoorTabs } from "@/components/outdoor/vendor-tabs";
import { ActionForm } from "@/components/outdoor/action-form";
import { F } from "@/components/outdoor/fields";
import { SubmitButton } from "@/components/ui/submit-button";
import { addPlayReport, saveScreenIntegration, testScreenIntegration } from "@/lib/actions/outdoor";
import { hasOutdoor } from "@/lib/data/features";
import { isoDay } from "@/lib/domain/outdoor";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

const PROVIDERS = ["broadsign", "scala", "xibo", "yodeck", "custom_api"] as const;

/**
 * Digital screens: connection settings per screen system and play reports.
 * Nothing here is shown as connected or verified until a real adapter passes a server test.
 */
export default async function Screens({ params }: { params: Promise<{ locale: Locale; org: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  if (!can("catalog.manage") || !(await hasOutdoor())) notFound();
  const t = await getTranslations("outdoorBiz");
  const format = await getFormatter();
  const supabase = await createClient();
  const [{ data: ints, error }, { data: screens }, { data: plays }, { data: orders }] = await Promise.all([
    supabase.from("outdoor_screen_integrations").select("*").eq("org_id", ws.id).order("provider"),
    supabase.from("outdoor_sites").select("id, code, city, slots, slot_seconds, hours").eq("org_id", ws.id).gt("slots", 1).order("code").limit(2000),
    supabase.from("outdoor_play_reports").select("id, site_id, day, plays, source, verified").eq("org_id", ws.id).order("day", { ascending: false }).limit(60),
    supabase.from("orders").select("id, number").eq("vendor_org_id", ws.id).eq("source", "outdoor").in("status", ["accepted", "in_production", "ready", "delivered"]).limit(200),
  ]);
  if (error) notFound();
  const code = new Map((screens ?? []).map((s) => [s.id, `${s.code} · ${s.city}`]));
  const card = "rounded-[18px] bg-paper p-5 ring-1 ring-line";
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="mb-4 text-[clamp(1.8rem,4vw,2.4rem)] font-extrabold tracking-[-0.01em]">{t("tabScreens")}</h1>
      <OutdoorTabs slug={ws.slug} active="/screens" manage />
      <p className="mb-5 rounded-[16px] bg-cream p-4 text-[0.95rem]">{t("screensHonest")}</p>
      <section className={card}>
        <h2 className="mb-3 text-lg font-extrabold">{t("screenSystems")}</h2>
        {(ints ?? []).length > 0 && (
          <ul className="mb-4 grid gap-2" data-testid="integrations">
            {(ints ?? []).map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] p-3 ring-1 ring-line">
                <span><span className="font-semibold">{t(`prov_${i.provider}`)}</span>{i.label ? ` · ${i.label}` : ""}
                  <span className="block text-sm text-ink-soft" dir="auto">{i.endpoint ?? t("noEndpoint")}</span>
                  {i.last_test_at && <span className="block text-sm text-wine">{t("lastTest", { date: format.dateTime(new Date(i.last_test_at), { dateStyle: "short", timeStyle: "short" }) })}: {t(`err_${i.last_error ?? "unknown"}`)}</span>}</span>
                <span className="flex items-center gap-2">
                  <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${i.status === "connected" ? "bg-ok/10 text-ok" : i.status === "failed" ? "bg-wine-tint text-wine" : "bg-mist"}`}>{t(`is2_${i.status}`)}</span>
                  <form action={testScreenIntegration}><input type="hidden" name="id" value={i.id} /><SubmitButton variant="quiet" size="sm">{t("testConnection")}</SubmitButton></form>
                </span>
              </li>
            ))}
          </ul>
        )}
        <ActionForm action={saveScreenIntegration} submit={t("saveIntegration")} ok={t("saved")} className="grid gap-3 sm:grid-cols-3">
          <input type="hidden" name="org" value={ws.id} />
          <F label={t("provider")} name="provider" defaultValue="broadsign">{PROVIDERS.map((p) => <option key={p} value={p}>{t(`prov_${p}`)}</option>)}</F>
          <F label={t("intLabel")} name="label" />
          <F label={t("endpoint")} name="endpoint" type="url" hint={t("endpointHint")} />
        </ActionForm>
      </section>
      <section className={`${card} mt-6`}>
        <h2 className="mb-1 text-lg font-extrabold">{t("playReports")}</h2>
        <p className="mb-3 text-sm text-ink-soft">{t("playReportsHint")}</p>
        {(screens ?? []).length === 0 ? <p className="text-ink-soft">{t("noScreens")}</p> : (
          <ActionForm action={addPlayReport} submit={t("addReport")} ok={t("reportSaved")} className="grid gap-3 sm:grid-cols-4" testId="play-form">
            <input type="hidden" name="org" value={ws.id} />
            <F label={t("site")} name="site" required>{(screens ?? []).map((s) => <option key={s.id} value={s.id}>{s.code} · {s.city}</option>)}</F>
            <F label={t("orderOpt")} name="order"><option value="">—</option>{(orders ?? []).map((o) => <option key={o.id} value={o.id}>{o.number}</option>)}</F>
            <F label={t("day")} name="day" type="date" required defaultValue={isoDay(new Date())} />
            <F label={t("plays")} name="plays" type="number" required min={0} />
          </ActionForm>
        )}
        {(plays ?? []).length > 0 && (
          <ul className="mt-4 divide-y divide-line text-sm">{(plays ?? []).map((p) => (
            <li key={p.id} className="flex justify-between py-2"><span>{code.get(p.site_id)} · {p.day}</span><span>{p.plays} · <span className="text-ink-soft">{p.verified ? t("verified") : t("manualUnverified")}</span></span></li>
          ))}</ul>
        )}
      </section>
    </div>
  );
}
