"use client";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { quoteCampaign, submitCampaign, type ServerQuote, type SubmitState } from "@/lib/actions/outdoor";
import { estimate, isoDay, typeName, type PriceRule, type PublicSite, type SiteType } from "@/lib/domain/outdoor";
import { shekel } from "@/lib/domain/pricing";
import { Notice } from "@/components/ui/notice";
import { useCampaign } from "./use-campaign";
import { fmt } from "./explorer";

type Buyer = { id: string; name: string };

/** Review the campaign: sites grouped by company, dates and options per site, server prices, then send. */
export function CampaignReview({ sites, types, rules, buyers, signedIn, loginHref, needWorkspace }: {
  sites: PublicSite[]; types: SiteType[]; rules: PriceRule[]; buyers: Buyer[]; signedIn: boolean; loginHref: string; needWorkspace: React.ReactNode;
}) {
  const t = useTranslations("outdoor");
  const te = useTranslations("errors");
  const locale = useLocale();
  const camp = useCampaign();
  const router = useRouter();
  const today = isoDay(new Date());
  const [quotes, setQuotes] = useState<Record<string, ServerQuote>>({});
  const [buyer, setBuyer] = useState(buyers[0]?.id ?? "");
  const [budget, setBudget] = useState("");
  const [note, setNote] = useState("");
  const [state, setState] = useState<SubmitState>(null);
  const [pending, start] = useTransition();
  const byId = useMemo(() => new Map(sites.map((s) => [s.id, s])), [sites]);
  const typeMap = useMemo(() => new Map(types.map((x) => [x.key, x])), [types]);
  const items = camp.draft.items.filter((i) => byId.has(i.site_id));
  const key = JSON.stringify(items);

  useEffect(() => { if (items.length) quoteCampaign(items).then(setQuotes); else setQuotes({}); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const groups = useMemo(() => {
    const m = new Map<string, { vendor: string; rows: typeof items }>();
    for (const i of items) { const s = byId.get(i.site_id)!; const g = m.get(s.org_id) ?? { vendor: s.vendor_name, rows: [] }; g.rows.push(i); m.set(s.org_id, g); }
    return [...m.values()];
  }, [items, byId]);
  const priceOf = (siteId: string) => {
    const q = quotes[siteId]; if (q) return q.ok ? q.total ?? 0 : null;
    const i = items.find((x) => x.site_id === siteId)!; const s = byId.get(siteId)!;
    const e = estimate(s, i.starts, i.ends, i.print, i.install, today, rules, items.filter((x) => byId.get(x.site_id)?.org_id === s.org_id).length); return e.ok ? e.total : null;
  };
  const subtotal = items.reduce((a, i) => a + (priceOf(i.site_id) ?? 0), 0);
  const vat = Math.round(subtotal * 0.18);
  const problems = items.filter((i) => quotes[i.site_id] && !quotes[i.site_id].ok);
  const overBudget = budget && Number(budget) > 0 && subtotal + vat > Number(budget) * 100;

  if (!camp.ready) return <div className="h-40 animate-pulse rounded-[20px] bg-mist" />;
  if (!items.length) {
    return (
      <div className="rounded-[24px] bg-cream p-8">
        <p className="text-xl font-bold">{t("emptyCampaign")}</p>
        <p className="mt-1 text-ink-soft">{t("emptyCampaignBody")}</p>
        <Link href="/outdoor" className="mt-5 inline-flex h-12 items-center rounded-full bg-tunnel px-6 font-semibold text-paper">{t("browseSites")}</Link>
      </div>
    );
  }

  const send = (mode: "order" | "quote") => start(async () => {
    const r = await submitCampaign({ buyerOrg: buyer, name: camp.draft.name || t("defaultName"), budget: budget ? Math.round(Number(budget)) : null, note, items, mode });
    if (!r || r.error || !r.id) { setState(r ?? { error: "generic" }); return; }
    camp.clear();
    router.push(`/outdoor/campaigns/${r.id}?new=1`);
  });

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <div className="grid content-start gap-6">
        <label className="grid gap-1.5 font-semibold">{t("campaignName")}
          <input value={camp.draft.name} onChange={(e) => camp.setName(e.target.value)} placeholder={t("defaultName")} maxLength={120} className="h-12 rounded-[12px] border border-line px-3.5 text-base font-normal" />
        </label>
        {groups.map((g) => (
          <section key={g.vendor} className="rounded-[20px] ring-1 ring-line">
            <h2 className="border-b border-line px-5 py-3 font-bold">{g.vendor}<span className="ms-2 text-sm font-normal text-ink-soft">{t("sitesN", { n: g.rows.length })}</span></h2>
            <ul className="divide-y divide-line">
              {g.rows.map((i) => {
                const s = byId.get(i.site_id)!; const q = quotes[i.site_id]; const price = priceOf(i.site_id);
                return (
                  <li key={i.site_id} className="flex gap-4 p-4" data-testid="campaign-row">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={s.images[0] ?? "/outdoor/billboard.svg"} alt="" className="size-20 shrink-0 rounded-[12px] object-cover" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-bold">{s.address ?? s.name}</p>
                      <p className="text-sm text-ink-soft">{s.city} · {typeName(typeMap.get(s.type_key), locale)} · {s.code}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                        <input type="date" aria-label={t("from")} value={i.starts} min={today} onChange={(e) => camp.upsert({ ...i, starts: e.target.value })} className="h-9 rounded-[10px] border border-line px-2" />
                        <span>—</span>
                        <input type="date" aria-label={t("to")} value={i.ends} min={i.starts} onChange={(e) => camp.upsert({ ...i, ends: e.target.value })} className="h-9 rounded-[10px] border border-line px-2" />
                        {s.print_fee > 0 && <label className="flex items-center gap-1.5"><input type="checkbox" checked={i.print} onChange={(e) => camp.upsert({ ...i, print: e.target.checked })} className="size-4 accent-[var(--color-tunnel)]" />{t("print")}</label>}
                        {s.install_fee > 0 && <label className="flex items-center gap-1.5"><input type="checkbox" checked={i.install} onChange={(e) => camp.upsert({ ...i, install: e.target.checked })} className="size-4 accent-[var(--color-tunnel)]" />{t("install")}</label>}
                      </div>
                      {q && !q.ok && <p className="mt-1 text-sm font-semibold text-wine" role="alert">{q.error === "min_days" ? t("minDays", { n: q.min_days ?? s.min_days }) : q.error === "past" ? t("pastDates") : q.error === "unavailable" ? t("noLongerOffered") : t("badDates")}</p>}
                    </div>
                    <div className="shrink-0 text-end">
                      <p className="font-bold">{price === null ? "—" : shekel(price, locale)}</p>
                      <p className="text-xs text-ink-soft">{t("dates", { from: fmt(i.starts, locale), to: fmt(i.ends, locale) })}</p>
                      <button type="button" onClick={() => camp.remove(i.site_id)} className="mt-1 text-sm font-semibold text-ink-soft underline-offset-4 hover:text-ink hover:underline">{t("remove")}</button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        <Link href="/outdoor" className="justify-self-start font-semibold text-tunnel underline-offset-4 hover:underline">{t("addMore")}</Link>
      </div>

      <aside className="grid content-start gap-4 rounded-[24px] bg-paper p-6 ring-1 ring-line lg:sticky lg:top-24">
        <h2 className="text-xl font-extrabold">{t("summary")}</h2>
        <div className="grid gap-1.5 text-[0.95rem]">
          <div className="flex justify-between"><span>{t("sitesN", { n: items.length })} · {t("companiesN", { n: groups.length })}</span><span>{shekel(subtotal, locale)}</span></div>
          <div className="flex justify-between text-ink-soft"><span>{t("vat")}</span><span>{shekel(vat, locale)}</span></div>
          <div className="mt-1 flex justify-between border-t border-line pt-2 text-lg font-extrabold"><span>{t("total")}</span><span data-testid="campaign-total">{shekel(subtotal + vat, locale)}</span></div>
        </div>
        <label className="grid gap-1 text-sm font-semibold">{t("budget")}
          <input type="number" min={0} inputMode="numeric" value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="₪" className="h-11 rounded-[12px] border border-line px-3 font-normal" /></label>
        {overBudget && <p className="text-sm font-semibold text-wine">{t("overBudget")}</p>}
        <label className="grid gap-1 text-sm font-semibold">{t("noteToCompanies")}
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={2000} className="rounded-[12px] border border-line p-3 font-normal" placeholder={t("noteHint")} /></label>
        <p className="text-sm text-ink-soft">{t("howItWorks", { n: groups.length })}</p>
        {state?.error && <Notice tone="bad">{t.has(`err_${state.error}`) ? t(`err_${state.error}`, { code: state.detail ?? "" }) : te(state.error)}</Notice>}
        {!signedIn ? (
          <Link href={loginHref} className="inline-flex h-13 items-center justify-center rounded-full bg-tunnel px-7 font-semibold text-paper">{t("loginToSend")}</Link>
        ) : buyers.length === 0 ? needWorkspace : (
          <>
            {buyers.length > 1 && (
              <label className="grid gap-1 text-sm font-semibold">{t("orderAs")}
                <select value={buyer} onChange={(e) => setBuyer(e.target.value)} className="h-11 rounded-[12px] border border-line px-3 font-normal">{buyers.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
            )}
            <button type="button" onClick={() => send("order")} disabled={pending || problems.length > 0} aria-busy={pending}
              className="inline-flex h-13 items-center justify-center rounded-full bg-tunnel px-7 font-semibold text-paper hover:bg-tunnel-deep disabled:opacity-40">{pending ? t("sending") : t("sendCampaign")}</button>
            <button type="button" onClick={() => send("quote")} disabled={pending || problems.length > 0}
              className="inline-flex h-12 items-center justify-center rounded-full px-6 font-semibold ring-1 ring-line hover:ring-ink disabled:opacity-40">{t("askProposals")}</button>
            <p className="text-xs text-ink-soft">{t("askProposalsHint")}</p>
          </>
        )}
        <p className="text-xs text-ink-soft">{t("noPaymentYet")}</p>
      </aside>
    </div>
  );
}
