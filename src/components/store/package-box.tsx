import { getTranslations } from "next-intl/server";
import type { PackageTerms } from "@/lib/domain/package-terms";

/** On a monthly package's page: what each month includes and the terms, with the ad budget shown as separate. */
export async function PackageBox({ terms }: { terms: PackageTerms }) {
  const t = await getTranslations("packages");
  return (
    <section className="mt-6 rounded-[20px] bg-sky/40 p-5" aria-labelledby="pkg-in" data-testid="package-box">
      <h2 id="pkg-in" className="text-lg font-extrabold">{t("eachMonth")}</h2>
      <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
        {terms.items.map((i) => <li key={i.label} className="flex justify-between gap-3 rounded-[12px] bg-paper px-3 py-2"><span>{i.label}</span><span className="font-bold tabular-nums">{i.qty}</span></li>)}
      </ul>
      <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
        <div><dt className="text-ink-soft">{t("minPeriod")}</dt><dd className="font-semibold">{t("months", { n: terms.min_months ?? 1 })}</dd></div>
        <div><dt className="text-ink-soft">{t("cancellation")}</dt><dd className="font-semibold">{terms.notice_days ? t("noticeOf", { n: terms.notice_days }) : t("noNotice")}</dd></div>
      </dl>
      {terms.extras && <p className="mt-3 text-sm"><span className="font-semibold">{t("costsExtra")}: </span>{terms.extras}</p>}
      {terms.ad_budget && terms.ad_budget !== "none" && (
        <p className="mt-3 rounded-[12px] bg-paper p-3 text-sm" data-testid="ad-budget">
          <span className="font-semibold">{t(`adPublic_${terms.ad_budget}`)}</span> {t("adNotIncluded")}{terms.ad_budget_note ? ` ${terms.ad_budget_note}` : ""}
        </p>
      )}
      <p className="mt-3 text-xs text-ink-soft">{t("renewNote")}</p>
    </section>
  );
}
