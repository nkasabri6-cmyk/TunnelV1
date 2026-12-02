"use client";
import { useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { sendProposal, type SiteState } from "@/lib/actions/outdoor";
import { addDays, isoDay } from "@/lib/domain/outdoor";
import { shekel } from "@/lib/domain/pricing";
import { Notice } from "@/components/ui/notice";

export type EdItem = { site_id: string; label: string; starts: string; ends: string; print: boolean; install: boolean; list: number; price: number; alternative: boolean; replaces?: string; note?: string };

/** The company's answer: adjust each price (the list price stays visible), add alternative sites, set validity and a note. */
export function ProposalEditor({ proposal, initial, sites, validUntil, note }: { proposal: string; initial: EdItem[]; sites: { id: string; label: string; price_week: number }[]; validUntil?: string; note?: string }) {
  const t = useTranslations("outdoorBiz");
  const te = useTranslations("errors");
  const locale = useLocale();
  const router = useRouter();
  const [items, setItems] = useState<EdItem[]>(initial);
  const [valid, setValid] = useState(validUntil ?? addDays(isoDay(new Date()), 14));
  const [msg, setMsg] = useState(note ?? "");
  const [alt, setAlt] = useState("");
  const [state, setState] = useState<SiteState>(null);
  const [pending, start] = useTransition();
  const upd = (i: number, p: Partial<EdItem>) => setItems((x) => x.map((it, j) => (j === i ? { ...it, ...p } : it)));
  const base = items.find((i) => !i.alternative);
  const total = items.filter((i) => !i.alternative).reduce((a, i) => a + i.price, 0);
  const list = items.filter((i) => !i.alternative).reduce((a, i) => a + i.list, 0);
  const send = () => start(async () => {
    const r = await sendProposal({ proposal, validUntil: valid, note: msg, items: items.map((i) => ({ site_id: i.site_id, starts: i.starts, ends: i.ends, print: i.print, install: i.install, price: i.price, alternative: i.alternative, replaces: i.replaces ?? "", note: i.note ?? "" })) });
    setState(r); if (r?.ok) router.refresh();
  });
  return (
    <div className="grid gap-4">
      {state?.error && <Notice tone="bad">{t.has(state.error) ? t(state.error, { code: String(state.result?.detail ?? "") }) : te(state.error)}</Notice>}
      {state?.ok && <Notice tone="ok">{t("proposalSent")}</Notice>}
      <ul className="grid gap-2">
        {items.map((i, n) => (
          <li key={i.site_id + n} className={`grid gap-2 rounded-[16px] p-4 ring-1 ${i.alternative ? "bg-cream ring-line" : "bg-paper ring-line"} sm:grid-cols-[1fr_auto] sm:items-center`} data-testid="proposal-item">
            <div className="min-w-0">
              <p className="font-bold">{i.alternative && <span className="me-2 rounded-full bg-ink px-2 py-0.5 text-xs text-paper">{t("alternative")}</span>}{i.label}</p>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
                <input type="date" aria-label={t("from")} value={i.starts} onChange={(e) => upd(n, { starts: e.target.value })} className="h-9 rounded-[10px] border border-line px-2" />
                <span>—</span>
                <input type="date" aria-label={t("to")} value={i.ends} min={i.starts} onChange={(e) => upd(n, { ends: e.target.value })} className="h-9 rounded-[10px] border border-line px-2" />
                <span className="text-ink-soft">{t("listPrice", { price: shekel(i.list, locale) })}</span>
              </div>
              {i.alternative && <input aria-label={t("altNote")} placeholder={t("altNote")} value={i.note ?? ""} maxLength={300} onChange={(e) => upd(n, { note: e.target.value })} className="mt-2 h-9 w-full rounded-[10px] border border-line px-2 text-sm" />}
            </div>
            <div className="flex items-center gap-2">
              <label className="grid text-xs font-semibold">{t("yourPrice")}
                <input type="number" min={0} step={10} value={i.price / 100} onChange={(e) => upd(n, { price: Math.round(Number(e.target.value) * 100) })} className="h-10 w-32 rounded-[10px] border border-line px-2 text-base" data-testid="price-input" /></label>
              {i.alternative && <button type="button" onClick={() => setItems((x) => x.filter((_, j) => j !== n))} className="mt-4 text-sm font-semibold text-ink-soft underline">{t("remove")}</button>}
            </div>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-end gap-2 rounded-[16px] bg-mist p-3">
        <label className="grid gap-1 text-xs font-semibold">{t("addAlternative")}
          <select value={alt} onChange={(e) => setAlt(e.target.value)} className="h-10 rounded-full border border-line bg-paper px-3 text-sm" data-testid="alt-select">
            <option value="">—</option>{sites.filter((s) => !items.some((i) => i.site_id === s.id)).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select></label>
        <button type="button" disabled={!alt || !base} onClick={() => {
          const s = sites.find((x) => x.id === alt)!; const weeks = Math.ceil(((Date.parse(base!.ends) - Date.parse(base!.starts)) / 86400000 + 1) / 7);
          setItems((x) => [...x, { site_id: s.id, label: s.label, starts: base!.starts, ends: base!.ends, print: false, install: false, list: s.price_week * weeks, price: s.price_week * weeks, alternative: true, replaces: base!.site_id }]); setAlt("");
        }} className="h-10 rounded-full bg-paper px-4 text-sm font-semibold ring-1 ring-line disabled:opacity-40">{t("add")}</button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm font-semibold">{t("validUntil")}<input type="date" value={valid} onChange={(e) => setValid(e.target.value)} className="h-11 rounded-[12px] border border-line px-3" /></label>
        <label className="grid gap-1 text-sm font-semibold sm:col-span-2">{t("noteToCustomer")}<textarea value={msg} onChange={(e) => setMsg(e.target.value)} rows={3} maxLength={2000} className="rounded-[12px] border border-line p-3 font-normal" /></label>
      </div>
      <p className="font-bold">{t("proposalTotal", { price: shekel(total, locale) })}{total < list && <span className="ms-2 text-sm font-normal text-ok">{t("saves", { price: shekel(list - total, locale) })}</span>}</p>
      <button type="button" onClick={send} disabled={pending} className="h-12 justify-self-start rounded-full bg-tunnel px-6 font-semibold text-paper disabled:opacity-40">{pending ? t("sending") : t("sendProposal")}</button>
    </div>
  );
}
