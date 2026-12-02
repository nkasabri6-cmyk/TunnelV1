"use client";
import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { siteCalendar } from "@/lib/actions/outdoor";
import { addDays, estimate, isoDay, typeName, type PriceRule, type PublicSite, type SiteType } from "@/lib/domain/outdoor";
import { shekel } from "@/lib/domain/pricing";
import { useCompare, type useCampaign } from "./use-campaign";

type Day = { day: string; free: number; total: number };

/** Site details: photos, facts, a 12-week availability strip, dates, production options, price and "add to campaign". */
export function SiteSheet({ site, type, from, to, onClose, camp, rules, sites }: {
  site: PublicSite; type?: SiteType; from: string; to: string; onClose: () => void; camp: ReturnType<typeof useCampaign>; rules: PriceRule[]; sites: PublicSite[];
}) {
  const t = useTranslations("outdoor");
  const locale = useLocale();
  const today = isoDay(new Date());
  const existing = camp.draft.items.find((x) => x.site_id === site.id);
  const [starts, setStarts] = useState(existing?.starts ?? from);
  const [ends, setEnds] = useState(existing?.ends ?? to);
  const [print, setPrint] = useState(existing?.print ?? site.print_fee > 0);
  const [install, setInstall] = useState(existing?.install ?? site.install_fee > 0);
  const [img, setImg] = useState(0);
  const cmp = useCompare();
  const [cal, setCal] = useState<Day[] | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const calFrom = today;

  useEffect(() => { let live = true; setCal(null); siteCalendar(site.id, calFrom, 84).then((d) => live && setCal(d)); return () => { live = false; }; }, [site.id, calFrom]);
  useEffect(() => {
    ref.current?.focus();
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [onClose]);

  const volume = camp.draft.items.filter((x) => x.site_id !== site.id && sites.find((y) => y.id === x.site_id)?.org_id === site.org_id).length + 1;
  const e = estimate(site, starts, ends, print, install, today, rules, volume);
  const nextVolume = rules.filter((r) => r.org_id === site.org_id && r.kind === "volume" && (r.min_sites ?? 0) > volume).sort((a, b) => (a.min_sites ?? 0) - (b.min_sites ?? 0))[0];
  const clash = cal ? cal.some((d) => d.day >= starts && d.day <= ends && d.free < 1) : false;
  const weeks = cal ? Array.from({ length: 12 }, (_, w) => cal.slice(w * 7, w * 7 + 7)) : [];
  const err = !e.ok ? (e.error === "min_days" ? t("minDays", { n: e.min_days ?? site.min_days }) : e.error === "past" ? t("pastDates") : t("badDates")) : clash ? t("clash") : null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 sm:items-stretch sm:justify-end" onClick={onClose}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="site-title" onClick={(x) => x.stopPropagation()} data-testid="site-sheet"
        className="max-h-[92dvh] w-full overflow-y-auto rounded-t-[28px] bg-paper outline-none sm:max-h-none sm:max-w-[520px] sm:rounded-none sm:rounded-s-[28px]">
        <div className="relative aspect-[4/3] bg-mist">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={site.images[img] ?? "/outdoor/billboard.svg"} alt={t("photoOf", { name: site.name })} className="h-full w-full object-cover" />
          <button type="button" onClick={onClose} aria-label={t("close")} className="absolute end-3 top-3 grid size-10 place-items-center rounded-full bg-paper text-xl shadow">×</button>
          {site.images.length > 1 && (
            <div className="absolute inset-x-0 bottom-3 flex justify-center gap-1.5">
              {site.images.map((_, i) => <button key={i} type="button" aria-label={t("photoN", { n: i + 1 })} aria-pressed={i === img} onClick={() => setImg(i)} className={`size-2.5 rounded-full ${i === img ? "bg-paper" : "bg-paper/50"}`} />)}
            </div>
          )}
        </div>
        <div className="grid gap-5 p-5 sm:p-6">
          <div>
            <p className="text-sm font-semibold text-ink-soft">{typeName(type, locale)} · {site.code}</p>
            <h2 id="site-title" className="mt-1 text-2xl font-extrabold leading-tight">{site.address ?? site.name}</h2>
            <p className="text-ink-soft">{site.city} · {site.vendor_name}</p>
          </div>
          <dl className="grid grid-cols-2 gap-3 text-[0.95rem]">
            {site.width_cm && site.height_cm && <Fact k={t("size")} v={`${site.width_cm / 100} × ${site.height_cm / 100} ${t("m")}`} />}
            {site.facing && <Fact k={t("facing")} v={site.facing} />}
            <Fact k={t("lighting")} v={site.lit ? t("lit") : t("notLit")} />
            {site.digital && <Fact k={t("screen")} v={t("screenFacts", { slots: site.slots, sec: site.slot_seconds ?? 10 })} />}
            {site.hours && <Fact k={t("hours")} v={site.hours} />}
            <Fact k={t("minPeriod")} v={t("daysN", { n: site.min_days })} />
            <Fact k={t("priceWeek")} v={shekel(site.price_week, locale)} />
            <Fact k={t("priceMonth")} v={shekel(site.price_month, locale)} />
          </dl>
          {site.description && <p className="text-[0.95rem] text-ink-soft">{site.description}</p>}

          <section aria-labelledby="avail-h">
            <h3 id="avail-h" className="mb-2 font-bold">{t("availability")}</h3>
            {!cal ? <div className="h-16 animate-pulse rounded-[12px] bg-mist" /> : (
              <div className="grid grid-cols-12 gap-1" data-testid="availability">
                {weeks.map((w, i) => {
                  const minFree = Math.min(...w.map((d) => d.free)); const tot = w[0]?.total ?? 1;
                  const state = minFree >= tot ? "free" : minFree <= 0 ? (w.every((d) => d.free <= 0) ? "busy" : "part") : "part";
                  return (
                    <button key={i} type="button" title={`${w[0]?.day} — ${t(`wk_${state}`)}`} onClick={() => { setStarts(w[0].day < today ? today : w[0].day); setEnds(addDays(w[0].day, Math.max(site.min_days, 14) - 1)); }}
                      className={`grid h-14 place-items-center rounded-[8px] text-[11px] font-semibold ${state === "free" ? "bg-tunnel-tint text-tunnel" : state === "part" ? "bg-cream text-ink" : "bg-mist text-ink-soft line-through"}`}>
                      {new Intl.DateTimeFormat(locale, { day: "numeric", month: "numeric", timeZone: "UTC" }).format(new Date(`${w[0]?.day}T00:00:00Z`))}
                    </button>
                  );
                })}
              </div>
            )}
            <p className="mt-2 flex flex-wrap gap-3 text-xs text-ink-soft">
              <span><i className="me-1 inline-block size-2.5 rounded-sm bg-tunnel-tint align-middle" />{t("wk_free")}</span>
              <span><i className="me-1 inline-block size-2.5 rounded-sm bg-cream align-middle ring-1 ring-line" />{t("wk_part")}</span>
              <span><i className="me-1 inline-block size-2.5 rounded-sm bg-mist align-middle" />{t("wk_busy")}</span>
            </p>
          </section>

          <section className="grid gap-3">
            <div className="grid grid-cols-2 gap-3">
              <label className="grid gap-1 text-sm font-semibold">{t("from")}<input type="date" value={starts} min={today} onChange={(x) => setStarts(x.target.value)} className="h-12 rounded-[12px] border border-line px-3" /></label>
              <label className="grid gap-1 text-sm font-semibold">{t("to")}<input type="date" value={ends} min={starts} onChange={(x) => setEnds(x.target.value)} className="h-12 rounded-[12px] border border-line px-3" /></label>
            </div>
            {site.print_fee > 0 && <label className="flex items-center justify-between gap-3"><span className="flex items-center gap-3"><input type="checkbox" checked={print} onChange={(x) => setPrint(x.target.checked)} className="size-5 accent-[var(--color-tunnel)]" />{t("addPrint")}</span><span className="text-ink-soft">{shekel(site.print_fee, locale)}</span></label>}
            {site.install_fee > 0 && <label className="flex items-center justify-between gap-3"><span className="flex items-center gap-3"><input type="checkbox" checked={install} onChange={(x) => setInstall(x.target.checked)} className="size-5 accent-[var(--color-tunnel)]" />{t("addInstall")}</span><span className="text-ink-soft">{shekel(site.install_fee, locale)}</span></label>}
          </section>

          <div className="rounded-[16px] bg-cream p-4">
            {e.ok ? (
              <>
                <div className="flex justify-between text-[0.95rem]"><span>{t("spaceFor", { days: e.days })}</span><span>{shekel(e.base, locale)}</span></div>
                {e.rules.map((r) => (
                  <div key={r.name + r.kind} className={`flex justify-between text-[0.95rem] ${r.amount < 0 ? "text-ok" : ""}`} data-testid="rule-line">
                    <span>{r.name} <span className="text-ink-soft">({r.percent > 0 ? "+" : ""}{r.percent}%{r.days ? ` · ${t("daysN", { n: r.days })}` : ""})</span></span><span>{shekel(r.amount, locale)}</span>
                  </div>
                ))}
                {e.print > 0 && <div className="flex justify-between text-[0.95rem]"><span>{t("print")}</span><span>{shekel(e.print, locale)}</span></div>}
                {e.install > 0 && <div className="flex justify-between text-[0.95rem]"><span>{t("install")}</span><span>{shekel(e.install, locale)}</span></div>}
                <div className="mt-2 flex justify-between border-t border-line pt-2 text-lg font-extrabold"><span>{t("totalBeforeVat")}</span><span data-testid="site-total">{shekel(e.total, locale)}</span></div>
              </>
            ) : null}
            {nextVolume && <p className="mt-2 text-sm text-ink-soft">{t("volumeHint", { n: nextVolume.min_sites ?? 0, pct: Math.abs(Number(nextVolume.percent)) })}</p>}
            {err && <p role="alert" className="text-[0.95rem] font-semibold text-wine">{err}</p>}
          </div>
          <div className="sticky bottom-0 -mx-5 flex gap-2 border-t border-line bg-paper px-5 py-3 sm:-mx-6 sm:px-6">
            <button type="button" aria-pressed={cmp.has(site.id)} disabled={!cmp.has(site.id) && cmp.full} onClick={() => cmp.toggle(site.id)}
              className={`h-12 rounded-full px-4 text-sm font-semibold ring-1 disabled:opacity-40 ${cmp.has(site.id) ? "bg-ink text-paper ring-ink" : "ring-line hover:ring-ink"}`}>{cmp.has(site.id) ? t("inCompare") : t("compare")}</button>
            {existing && <button type="button" onClick={() => { camp.remove(site.id); onClose(); }} className="h-12 rounded-full px-5 font-semibold ring-1 ring-line hover:ring-ink">{t("removeFromCampaign")}</button>}
            <button type="button" disabled={!e.ok || clash} onClick={() => { camp.upsert({ site_id: site.id, starts, ends, print, install }); onClose(); }}
              className="h-12 flex-1 rounded-full bg-tunnel px-6 font-semibold text-paper hover:bg-tunnel-deep disabled:opacity-40">{existing ? t("updateCampaign") : t("addToCampaign")}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Fact({ k, v }: { k: string; v: string }) {
  return <div className="rounded-[12px] bg-mist px-3 py-2"><dt className="text-xs text-ink-soft">{k}</dt><dd className="font-semibold">{v}</dd></div>;
}
