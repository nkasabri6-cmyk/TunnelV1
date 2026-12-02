"use client";
import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { freeSites } from "@/lib/actions/outdoor";
import { estimate, isoDay, typeName, type PriceRule, type PublicSite, type SiteType } from "@/lib/domain/outdoor";
import { shekel } from "@/lib/domain/pricing";
import { useCampaign, useCompare } from "./use-campaign";

/** Side-by-side comparison of up to 4 sites for the same dates. */
export function CompareView({ sites, types, rules, from, to }: { sites: PublicSite[]; types: SiteType[]; rules: PriceRule[]; from: string; to: string }) {
  const t = useTranslations("outdoor");
  const locale = useLocale();
  const cmp = useCompare();
  const camp = useCampaign();
  const today = isoDay(new Date());
  const chosen = cmp.ids.map((id) => sites.find((s) => s.id === id)).filter((s): s is PublicSite => !!s);
  const [free, setFree] = useState<Record<string, boolean>>({});
  useEffect(() => { if (chosen.length) freeSites(chosen.map((s) => s.id), from, to).then(setFree); }, [cmp.ids.join(","), from, to]); // eslint-disable-line react-hooks/exhaustive-deps
  if (chosen.length === 0) return <div className="rounded-[20px] bg-cream p-6"><p className="font-bold">{t("compareEmpty")}</p><Link href="/outdoor" className="mt-3 inline-block font-semibold text-tunnel">{t("browseSites")}</Link></div>;
  const est = chosen.map((s) => estimate(s, from, to, false, false, today, rules));
  const best = Math.min(...est.map((e) => (e.ok ? e.space / e.days : Infinity)));
  const rowsDef: [string, (s: PublicSite, i: number) => React.ReactNode][] = [
    [t("type"), (s) => typeName(types.find((x) => x.key === s.type_key), locale)],
    [t("city"), (s) => s.city],
    [t("size"), (s) => (s.width_cm && s.height_cm ? `${s.width_cm / 100} × ${s.height_cm / 100} ${t("m")}` : "—")],
    [t("lighting"), (s) => (s.lit ? t("lit") : t("notLit"))],
    [t("screen"), (s) => (s.digital ? t("screenFacts", { slots: s.slots, sec: s.slot_seconds ?? 10 }) : "—")],
    [t("minPeriod"), (s) => t("daysN", { n: s.min_days })],
    [t("priceWeek"), (s) => shekel(s.price_week, locale)],
    [t("priceMonth"), (s) => shekel(s.price_month, locale)],
    [t("forYourDates"), (_, i) => { const e = est[i]; return e.ok ? <span className="font-bold">{shekel(e.space, locale)}</span> : t("minDays", { n: chosen[i].min_days }); }],
    [t("perDay"), (_, i) => { const e = est[i]; return e.ok ? <span className={e.space / e.days === best ? "font-bold text-ok" : ""}>{shekel(Math.round(e.space / e.days), locale)}</span> : "—"; }],
    [t("availability"), (s) => (free[s.id] === undefined ? "…" : free[s.id] ? <span className="font-semibold text-ok">{t("wk_free")}</span> : <span className="font-semibold text-wine">{t("busyForDates")}</span>)],
    [t("company"), (s) => s.vendor_name],
  ];
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] border-separate border-spacing-x-2 text-[0.95rem]" data-testid="compare-table">
        <thead><tr><th className="w-36" />{chosen.map((s) => (
          <th key={s.id} className="align-top text-start font-normal">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={s.images[0] ?? "/outdoor/billboard.svg"} alt="" className="aspect-[4/3] w-full rounded-[14px] object-cover" />
            <p className="mt-2 font-bold">{s.address ?? s.name}</p><p className="text-sm text-ink-soft">{s.code}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" disabled={camp.has(s.id) || est[chosen.indexOf(s)].ok === false || free[s.id] === false} onClick={() => camp.upsert({ site_id: s.id, starts: from, ends: to, print: s.print_fee > 0, install: s.install_fee > 0 })}
                className="h-9 rounded-full bg-tunnel px-3 text-sm font-semibold text-paper disabled:opacity-40">{camp.has(s.id) ? t("inCampaign") : t("addToCampaign")}</button>
              <button type="button" onClick={() => cmp.toggle(s.id)} className="h-9 rounded-full px-3 text-sm font-semibold ring-1 ring-line">{t("remove")}</button>
            </div>
          </th>
        ))}</tr></thead>
        <tbody>{rowsDef.map(([label, fn]) => (
          <tr key={label}><th className="border-t border-line py-2.5 text-start text-sm font-semibold text-ink-soft">{label}</th>{chosen.map((s, i) => <td key={s.id} className="border-t border-line py-2.5">{fn(s, i)}</td>)}</tr>
        ))}</tbody>
      </table>
      {camp.draft.items.length > 0 && <Link href="/outdoor/campaign" className="mt-6 inline-flex h-12 items-center rounded-full bg-ink px-6 font-semibold text-paper">{t("reviewCampaign")}</Link>}
    </div>
  );
}
