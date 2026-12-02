"use client";
import { useEffect, useMemo, useState, useTransition } from "react";
import dynamic from "next/dynamic";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { freeSites } from "@/lib/actions/outdoor";
import { addDays, estimate, isoDay, typeName, type PriceRule, type PublicSite, type SiteType } from "@/lib/domain/outdoor";
import { shekel } from "@/lib/domain/pricing";
import { useCampaign, useCompare } from "./use-campaign";
import { SiteSheet } from "./site-sheet";
import type { Pin } from "./site-map";

const SiteMap = dynamic(() => import("./site-map").then((m) => m.SiteMap), { ssr: false, loading: () => <div className="h-full w-full animate-pulse bg-mist" /> });

type Filters = { city: string; type: string; max: string; from: string; to: string; lit: boolean; digital: "" | "yes" | "no"; free: boolean; q: string };

/** Customer side of TUNNEL Outdoor: filter, see the sites on a map, open a site, build a campaign. */
export function OutdoorExplorer({ sites, types, rules, initial }: { sites: PublicSite[]; types: SiteType[]; rules: PriceRule[]; initial: Partial<Filters> }) {
  const t = useTranslations("outdoor");
  const locale = useLocale();
  const camp = useCampaign();
  const cmp = useCompare();
  const today = isoDay(new Date());
  const [f, setF] = useState<Filters>({ city: "", type: "", max: "", from: addDays(today, 14), to: addDays(today, 41), lit: false, digital: "", free: true, q: "", ...initial });
  const [free, setFree] = useState<Record<string, boolean>>({});
  const [pending, start] = useTransition();
  const [open, setOpen] = useState<string | null>(null);
  const [view, setView] = useState<"list" | "map">("list");
  const [limit, setLimit] = useState(48);
  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => { setF((x) => ({ ...x, [k]: v })); setLimit(48); };
  const cities = useMemo(() => [...new Set(sites.map((s) => s.city))].sort((a, b) => a.localeCompare(b, "he")), [sites]);
  const typeMap = useMemo(() => new Map(types.map((x) => [x.key, x])), [types]);
  const datesOk = /^\d{4}-\d{2}-\d{2}$/.test(f.from) && /^\d{4}-\d{2}-\d{2}$/.test(f.to) && f.to >= f.from;

  useEffect(() => {
    if (!datesOk) { setFree({}); return; }
    start(async () => setFree(await freeSites(sites.map((s) => s.id), f.from, f.to)));
  }, [f.from, f.to, datesOk, sites]);

  const shown = useMemo(() => sites.filter((s) =>
    (!f.city || s.city === f.city) && (!f.type || s.type_key === f.type) && (!f.max || s.price_week <= Number(f.max) * 100)
    && (!f.lit || s.lit) && (f.digital === "" || (f.digital === "yes") === s.digital)
    && (!f.free || !datesOk || free[s.id] !== false)
    && (!f.q || `${s.name} ${s.address ?? ""} ${s.city} ${s.code} ${s.vendor_name}`.toLowerCase().includes(f.q.toLowerCase()))), [sites, f, free, datesOk]);

  const cityCount = useMemo(() => { const m = new Map<string, number>(); for (const s of sites) m.set(s.city, (m.get(s.city) ?? 0) + 1); return m; }, [sites]);
  shown.sort((a, b) => (cityCount.get(b.city) ?? 0) - (cityCount.get(a.city) ?? 0) || a.city.localeCompare(b.city) || b.price_week - a.price_week);
  const pins: Pin[] = shown.filter((s) => s.lat !== null && s.lng !== null).map((s) => ({
    id: s.id, lat: s.lat!, lng: s.lng!, label: shekel(s.price_week, locale).replace(/\.00$/, ""), title: `${s.name} — ${s.vendor_name}`,
    state: camp.has(s.id) ? "picked" : datesOk && free[s.id] === false ? "busy" : datesOk && free[s.id] ? "free" : "unknown",
  }));
  const total = camp.draft.items.reduce((a, it) => {
    const s = sites.find((x) => x.id === it.site_id); if (!s) return a;
    const vol = camp.draft.items.filter((x) => sites.find((y) => y.id === x.site_id)?.org_id === s.org_id).length;
    const e = estimate(s, it.starts, it.ends, it.print, it.install, today, rules, vol); return a + (e.ok ? e.total : 0);
  }, 0);
  const site = open ? sites.find((s) => s.id === open) ?? null : null;
  const control = "h-11 rounded-full bg-paper px-4 text-[0.95rem] ring-1 ring-line focus:ring-ink focus:outline-none";

  return (
    <div className="pb-28">
      <div className="z-20 border-b border-line bg-paper/95 backdrop-blur lg:sticky lg:top-[72px]">
        <div className="mx-auto flex max-w-[1480px] items-end gap-2 overflow-x-auto px-4 py-3 sm:px-6 lg:flex-wrap lg:overflow-visible">
          <label className="grid shrink-0 gap-1 text-xs font-semibold text-ink-soft">{t("from")}
            <input type="date" aria-label={t("from")} value={f.from} min={today} onChange={(e) => set("from", e.target.value)} className={control} /></label>
          <label className="grid shrink-0 gap-1 text-xs font-semibold text-ink-soft">{t("to")}
            <input type="date" aria-label={t("to")} value={f.to} min={f.from || today} onChange={(e) => set("to", e.target.value)} className={control} /></label>
          <label className="grid shrink-0 gap-1 text-xs font-semibold text-ink-soft">{t("city")}
            <select aria-label={t("city")} value={f.city} onChange={(e) => set("city", e.target.value)} className={control}><option value="">{t("allCities")}</option>{cities.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className="grid shrink-0 gap-1 text-xs font-semibold text-ink-soft">{t("type")}
            <select aria-label={t("type")} value={f.type} onChange={(e) => set("type", e.target.value)} className={control}><option value="">{t("allTypes")}</option>{types.map((x) => <option key={x.key} value={x.key}>{typeName(x, locale)}</option>)}</select></label>
          <label className="grid shrink-0 gap-1 text-xs font-semibold text-ink-soft">{t("maxWeek")}
            <input type="number" aria-label={t("maxWeek")} inputMode="numeric" min={0} step={100} value={f.max} placeholder="₪" onChange={(e) => set("max", e.target.value)} className={`${control} w-32`} /></label>
          <label className="grid shrink-0 gap-1 text-xs font-semibold text-ink-soft">{t("search")}
            <input type="search" value={f.q} onChange={(e) => set("q", e.target.value)} placeholder={t("searchHint")} className={`${control} w-48`} /></label>
          <div className="flex shrink-0 gap-2 pb-0.5 lg:flex-wrap">
            {([["free", t("availableOnly")], ["lit", t("litOnly")]] as const).map(([k, label]) => (
              <button key={k} type="button" aria-pressed={f[k]} onClick={() => set(k, !f[k])}
                className={`h-11 rounded-full px-4 text-[0.95rem] font-semibold ring-1 ${f[k] ? "bg-ink text-paper ring-ink" : "ring-line hover:ring-ink"}`}>{label}</button>
            ))}
            <button type="button" aria-pressed={f.digital === "yes"} onClick={() => set("digital", f.digital === "yes" ? "" : "yes")}
              className={`h-11 rounded-full px-4 text-[0.95rem] font-semibold ring-1 ${f.digital === "yes" ? "bg-ink text-paper ring-ink" : "ring-line hover:ring-ink"}`}>{t("digitalOnly")}</button>
          </div>
        </div>
      </div>

      <div className="mx-auto grid max-w-[1480px] gap-6 px-4 pt-5 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <section className={view === "map" ? "hidden lg:block" : ""} aria-live="polite">
          <p className="mb-4 font-semibold" data-testid="outdoor-count" data-count={shown.length}>
            {t("found", { n: shown.length })}{datesOk && <span className="font-normal text-ink-soft"> · {t("forDates", { from: fmt(f.from, locale), to: fmt(f.to, locale) })}</span>}
            {pending && <span className="ms-2 text-sm font-normal text-ink-soft">{t("checking")}</span>}
          </p>
          {shown.length === 0 ? (
            <div className="rounded-[20px] bg-cream p-6"><p className="font-bold">{t("noneTitle")}</p><p className="mt-1 text-ink-soft">{t("noneBody")}</p></div>
          ) : (
            <ul className="grid gap-x-5 gap-y-7 sm:grid-cols-2">
              {shown.slice(0, limit).map((s) => {
                const e = datesOk ? estimate(s, f.from, f.to, false, false, today, rules) : null;
                const busy = datesOk && free[s.id] === false;
                return (
                  <li key={s.id}>
                    <button type="button" onClick={() => setOpen(s.id)} className="group block w-full text-start" data-testid="site-card">
                      <div className="relative aspect-[4/3] overflow-hidden rounded-[18px] bg-mist">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={s.images[0] ?? "/outdoor/billboard.svg"} alt="" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" loading="lazy" />
                        <span className="absolute start-3 top-3 rounded-full bg-paper/95 px-2.5 py-1 text-xs font-bold">{typeName(typeMap.get(s.type_key), locale)}</span>
                        {camp.has(s.id) && <span className="absolute end-3 top-3 rounded-full bg-ink px-2.5 py-1 text-xs font-bold text-paper">{t("inCampaign")}</span>}
                        {busy && <span className="absolute inset-x-3 bottom-3 rounded-full bg-paper/95 px-3 py-1 text-center text-xs font-bold">{t("busyForDates")}</span>}
                      </div>
                      <div className="mt-2.5 flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate font-bold">{s.address ?? s.name}</p>
                          <p className="truncate text-[0.95rem] text-ink-soft">{s.city} · {s.vendor_name}</p>
                          <p className="text-[0.95rem] text-ink-soft">{[s.width_cm && s.height_cm ? `${s.width_cm / 100}×${s.height_cm / 100} ${t("m")}` : null, s.lit ? t("lit") : null, s.digital ? t("slotsShared", { n: s.slots }) : null].filter(Boolean).join(" · ")}</p>
                        </div>
                        <div className="shrink-0 text-end">
                          <p className="font-bold">{shekel(s.price_week, locale)}<span className="text-sm font-normal text-ink-soft"> / {t("week")}</span></p>
                          {e?.ok && <p className="text-sm text-ink-soft">{t("periodTotal", { price: shekel(e.space, locale) })}</p>}
                        </div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {shown.length > limit && (
            <button type="button" onClick={() => setLimit((n) => n + 48)} className="mx-auto mt-8 block h-12 rounded-full px-6 font-semibold ring-1 ring-line hover:ring-ink" data-testid="show-more">
              {t("showMore", { n: shown.length - limit })}
            </button>
          )}
        </section>
        <section className={`${view === "list" ? "hidden lg:block" : ""} lg:sticky lg:top-[170px] lg:h-[calc(100dvh-190px)]`}>
          <SiteMap pins={pins} active={open} onPick={setOpen} fitKey={`${f.city}|${f.type}`} className="h-[calc(100dvh-230px)] rounded-[20px] ring-1 ring-line lg:h-full" />
        </section>
      </div>

      <button type="button" onClick={() => setView(view === "list" ? "map" : "list")}
        className={`fixed ${camp.draft.items.length ? "bottom-[calc(env(safe-area-inset-bottom)+150px)]" : "bottom-[calc(env(safe-area-inset-bottom)+80px)]"} left-1/2 z-30 -translate-x-1/2 rounded-full bg-ink px-5 py-3 font-semibold text-paper shadow-lg lg:hidden`}>
        {view === "list" ? t("showMap") : t("showList")}
      </button>

      {cmp.ids.length > 1 && (
        <Link href={`/outdoor/compare?from=${f.from}&to=${f.to}`} data-testid="compare-link"
          className={`fixed end-4 z-30 rounded-full bg-paper px-4 py-2.5 text-sm font-semibold shadow-[0_8px_24px_-8px_rgb(0_0_0/0.35)] ring-1 ring-line ${camp.draft.items.length ? "bottom-[calc(env(safe-area-inset-bottom)+150px)] lg:bottom-28" : "bottom-[calc(env(safe-area-inset-bottom)+80px)] lg:bottom-6"}`}>
          {t("compareN", { n: cmp.ids.length })}
        </Link>
      )}
      {camp.ready && camp.draft.items.length > 0 && (
        <div className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+64px)] z-30 px-3 lg:bottom-4">
          <div className="mx-auto flex max-w-3xl items-center gap-3 rounded-[20px] bg-paper p-3 ps-5 shadow-[0_12px_40px_-12px_rgb(0_0_0/0.35)] ring-1 ring-line" data-testid="campaign-tray">
            <div className="min-w-0 flex-1">
              <p className="font-bold">{t("trayCount", { n: camp.draft.items.length })}</p>
              <p className="text-sm text-ink-soft">{t("trayTotal", { price: shekel(total, locale) })}</p>
            </div>
            <Link href="/outdoor/campaign" className="inline-flex h-12 items-center rounded-full bg-tunnel px-6 font-semibold text-paper hover:bg-tunnel-deep">{t("reviewCampaign")}</Link>
          </div>
        </div>
      )}

      {site && <SiteSheet site={site} type={typeMap.get(site.type_key)} from={f.from} to={f.to} onClose={() => setOpen(null)} camp={camp} rules={rules} sites={sites} />}
    </div>
  );
}

export const fmt = (iso: string, locale: string) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
