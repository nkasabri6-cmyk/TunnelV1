import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { OutdoorTabs } from "@/components/outdoor/vendor-tabs";
import { ActionForm } from "@/components/outdoor/action-form";
import { F } from "@/components/outdoor/fields";
import { SubmitButton } from "@/components/ui/submit-button";
import { saveRule, toggleRule } from "@/lib/actions/outdoor";
import { hasOutdoor } from "@/lib/data/features";
import { getSiteTypes } from "@/lib/data/outdoor";
import { typeName } from "@/lib/domain/outdoor";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Rule = { id: string; name: string; kind: string; percent: number; starts: string | null; ends: string | null; min_days: number | null; min_sites: number | null; city: string | null; type_key: string | null; active: boolean };

/** Pricing rules: seasons, holidays, longer bookings and several sites. Customers see the effect in every price. */
export default async function PricingRules({ params }: { params: Promise<{ locale: Locale; org: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  if (!can("catalog.manage") || !(await hasOutdoor())) notFound();
  const t = await getTranslations("outdoorBiz");
  const format = await getFormatter();
  const supabase = await createClient();
  const [{ data, error }, { data: cities }, types] = await Promise.all([
    supabase.from("outdoor_price_rules").select("*").eq("org_id", ws.id).order("kind").order("starts"),
    supabase.from("outdoor_sites").select("city").eq("org_id", ws.id), getSiteTypes(),
  ]);
  if (error) notFound();
  const rules = (data ?? []) as Rule[];
  const cityList = [...new Set((cities ?? []).map((c) => c.city))].sort();
  const lc = await getLocale();
  const d = (x: string) => format.dateTime(new Date(`${x}T00:00:00Z`), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const when = (r: Rule) => r.kind === "duration" ? t("fromDays", { n: r.min_days ?? 0 }) : r.kind === "volume" ? t("fromSites", { n: r.min_sites ?? 0 }) : `${d(r.starts!)} — ${d(r.ends!)}`;
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="mb-4 text-[clamp(1.8rem,4vw,2.4rem)] font-extrabold tracking-[-0.01em]">{t("tabPricing")}</h1>
      <OutdoorTabs slug={ws.slug} active="/pricing" manage />
      <p className="mb-5 text-ink-soft">{t("pricingIntro")}</p>
      {rules.length === 0 ? <p className="rounded-[18px] bg-cream p-5 text-ink-soft">{t("noRules")}</p> : (
        <ul className="grid gap-2" data-testid="rules">
          {rules.map((r) => (
            <li key={r.id} className={`flex flex-wrap items-center justify-between gap-3 rounded-[16px] bg-paper p-4 ring-1 ring-line ${r.active ? "" : "opacity-60"}`}>
              <span className="min-w-0">
                <span className="font-bold">{r.name}</span> <span className={`ms-1 rounded-full px-2 py-0.5 text-xs font-bold ${r.percent < 0 ? "bg-ok/10 text-ok" : "bg-wine-tint text-wine"}`}>{r.percent > 0 ? "+" : ""}{Number(r.percent)}%</span>
                <span className="block text-sm text-ink-soft">{t(`rk_${r.kind}`)} · {when(r)}{r.city ? ` · ${r.city}` : ""}{r.type_key ? ` · ${typeName(types.find((x) => x.key === r.type_key), lc)}` : ""}</span>
              </span>
              <span className="flex gap-2">
                <form action={toggleRule}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="active" value={String(!r.active)} /><SubmitButton variant="quiet" size="sm">{r.active ? t("pause") : t("activate")}</SubmitButton></form>
                <form action={toggleRule}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="active" value="false" /><input type="hidden" name="del" value="1" /><SubmitButton variant="quiet" size="sm">{t("delete")}</SubmitButton></form>
              </span>
            </li>
          ))}
        </ul>
      )}
      <section className="mt-8 rounded-[20px] bg-paper p-5 ring-1 ring-line">
        <h2 className="mb-3 text-lg font-extrabold">{t("addRule")}</h2>
        <ActionForm action={saveRule} submit={t("addRule")} ok={t("ruleSaved")} className="grid gap-3 sm:grid-cols-2" testId="rule-form">
          <input type="hidden" name="org" value={ws.id} />
          <F label={t("ruleName")} name="name" required />
          <F label={t("ruleKind")} name="kind" defaultValue="season">{["season", "holiday", "duration", "volume"].map((k) => <option key={k} value={k}>{t(`rk_${k}`)}</option>)}</F>
          <F label={t("rulePercent")} name="percent" type="number" required step="0.5" hint={t("rulePercentHint")} />
          <F label={t("ruleStarts")} name="starts" type="date" hint={t("ruleDatesHint")} />
          <F label={t("ruleEnds")} name="ends" type="date" />
          <F label={t("ruleMinDays")} name="min_days" type="number" min={2} hint={t("ruleMinDaysHint")} />
          <F label={t("ruleMinSites")} name="min_sites" type="number" min={2} hint={t("ruleMinSitesHint")} />
          <F label={t("ruleCity")} name="city"><option value="">{t("allCities")}</option>{cityList.map((c) => <option key={c}>{c}</option>)}</F>
          <F label={t("ruleType")} name="type_key"><option value="">{t("allTypes")}</option>{types.map((x) => <option key={x.key} value={x.key}>{typeName(x, lc)}</option>)}</F>
        </ActionForm>
      </section>
    </div>
  );
}
