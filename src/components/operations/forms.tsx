"use client";
import { useActionState, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { OpsState } from "@/lib/actions/operations";
import { Button } from "@/components/ui/button";

export function OpsForm({ action, children, submit, className = "grid gap-3", variant = "primary", size = "md", testId }: {
  action: (s: OpsState, f: FormData) => Promise<OpsState>; children?: React.ReactNode; submit: string; className?: string;
  variant?: "primary" | "quiet" | "ghost" | "danger"; size?: "sm" | "md"; testId?: string;
}) {
  const t = useTranslations("ops");
  const [state, run, pending] = useActionState<OpsState, FormData>(action, null);
  const [, start] = useTransition();
  return (
    <form className={className} data-testid={testId} onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); start(async () => { run(fd); }); }}>
      {children}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant={variant} size={size} disabled={pending} aria-busy={pending}>{submit}</Button>
        {state && <span role="status" className={`text-sm font-semibold ${state.error ? "text-bad" : "text-ok"}`}>
          {state.error ? (state.error === "busy" && state.detail ? t("busy", { title: state.detail }) : t(`e_${state.error}`)) : state.ok === "machineAssigned" ? t("machineAssigned", { name: state.detail ?? "" }) : t(state.ok!)}</span>}
      </div>
    </form>
  );
}

type Check = { text: string; done: boolean };
type Measure = { label: string; width_cm: number; height_cm: number; qty: number; material: string };

/** Checklist + measurements, kept in hidden JSON fields of the surrounding form. */
export function JobLists({ checklist, measurements, showMeasurements }: { checklist: Check[]; measurements: Measure[]; showMeasurements: boolean }) {
  const t = useTranslations("ops");
  const [items, setItems] = useState<Check[]>(checklist);
  const [draft, setDraft] = useState("");
  const [ms, setMs] = useState<Measure[]>(measurements);
  const area = ms.reduce((a, m) => a + (m.width_cm * m.height_cm * m.qty) / 10000, 0);
  const input = "h-10 w-full min-w-0 rounded-[var(--radius-field)] border border-line bg-sheet px-2";
  return (
    <div className="grid gap-5 [&>*]:min-w-0">
      <input type="hidden" name="checklist" value={JSON.stringify(items)} />
      <input type="hidden" name="measurements" value={JSON.stringify(ms)} />
      <fieldset className="grid gap-2" data-testid="checklist">
        <legend className="font-semibold">{t("checklist")}</legend>
        {items.map((c, i) => (
          <label key={i} className="flex items-center gap-2">
            <input type="checkbox" checked={c.done} onChange={() => setItems((xs) => xs.map((x, j) => (j === i ? { ...x, done: !x.done } : x)))} className="size-4" />
            <span className={c.done ? "text-ink-soft line-through" : ""}>{c.text}</span>
            <button type="button" className="ms-auto text-xs text-ink-soft underline" onClick={() => setItems((xs) => xs.filter((_, j) => j !== i))}>{t("remove")}</button>
          </label>
        ))}
        <div className="flex gap-2">
          <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={200} placeholder={t("addItem")} aria-label={t("addItem")} className={input}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (draft.trim()) { setItems((xs) => [...xs, { text: draft.trim(), done: false }]); setDraft(""); } } }} />
          <button type="button" className="shrink-0 rounded-full px-3 text-sm font-semibold ring-1 ring-line" onClick={() => { if (draft.trim()) { setItems((xs) => [...xs, { text: draft.trim(), done: false }]); setDraft(""); } }}>+</button>
        </div>
      </fieldset>
      {showMeasurements && (
        <fieldset className="grid gap-2" data-testid="measurements">
          <legend className="font-semibold">{t("measurements")}</legend>
          {ms.map((m, i) => (
            <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-[1.3fr_1fr_1fr_.7fr_1.2fr_auto] [&>*]:min-w-0">
              {(["label", "width_cm", "height_cm", "qty", "material"] as const).map((k) => (
                <input key={k} aria-label={t(k === "label" ? "m_label" : k === "width_cm" ? "m_width" : k === "height_cm" ? "m_height" : k === "qty" ? "m_qty" : "m_material")}
                  placeholder={t(k === "label" ? "m_label" : k === "width_cm" ? "m_width" : k === "height_cm" ? "m_height" : k === "qty" ? "m_qty" : "m_material")}
                  type={k === "label" || k === "material" ? "text" : "number"} min={0} value={m[k]} className={input}
                  onChange={(e) => setMs((xs) => xs.map((x, j) => (j === i ? { ...x, [k]: k === "label" || k === "material" ? e.target.value : Math.max(k === "qty" ? 1 : 0, Number(e.target.value) || 0) } : x)))} />
              ))}
              <button type="button" className="text-xs text-ink-soft underline" onClick={() => setMs((xs) => xs.filter((_, j) => j !== i))}>{t("remove")}</button>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="rounded-full px-3 py-1.5 text-sm font-semibold ring-1 ring-line" onClick={() => setMs((xs) => [...xs, { label: "", width_cm: 0, height_cm: 0, qty: 1, material: "" }])}>{t("addMeasure")}</button>
            {ms.length > 0 && <span className="tn-num text-sm font-semibold" data-area={area.toFixed(2)}>{t("area", { m2: area.toFixed(2) })}</span>}
          </div>
        </fieldset>
      )}
    </div>
  );
}

type Aud = { network: string; handle: string; followers: number; avg_views: number | null; engagement: number | null };
type Rate = { deliverable: string; price: number };
/** Media kit rows (audience, rates) kept in hidden JSON fields; prices are typed in shekels and stored in agorot. */
export function KitRows({ audience, rates }: { audience: Aud[]; rates: Rate[] }) {
  const t = useTranslations("ops");
  const [a, setA] = useState<Aud[]>(audience);
  const [r, setR] = useState<Rate[]>(rates);
  const input = "h-10 w-full min-w-0 rounded-[var(--radius-field)] border border-line bg-sheet px-2";
  return (
    <div className="grid gap-5 [&>*]:min-w-0">
      <input type="hidden" name="audience" value={JSON.stringify(a)} /><input type="hidden" name="rates" value={JSON.stringify(r)} />
      <fieldset className="grid gap-2">
        <legend className="font-semibold">{t("audience")}</legend>
        <p className="text-xs text-ink-soft">{t("selfReported")}</p>
        {a.map((x, i) => (
          <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1.2fr_1fr_1fr_.8fr_auto] [&>*]:min-w-0">
            <select aria-label={t("network")} value={x.network} className={input} onChange={(e) => setA((xs) => xs.map((y, j) => (j === i ? { ...y, network: e.target.value } : y)))}>
              {["instagram", "tiktok", "youtube", "facebook", "linkedin", "x"].map((n) => <option key={n} value={n}>{n}</option>)}</select>
            <input aria-label={t("handle")} placeholder={t("handle")} value={x.handle} maxLength={80} className={input} dir="ltr" onChange={(e) => setA((xs) => xs.map((y, j) => (j === i ? { ...y, handle: e.target.value } : y)))} />
            <input aria-label={t("followers")} placeholder={t("followers")} type="number" min={0} value={x.followers} className={input} onChange={(e) => setA((xs) => xs.map((y, j) => (j === i ? { ...y, followers: Math.max(0, Math.round(Number(e.target.value) || 0)) } : y)))} />
            <input aria-label={t("avgViews")} placeholder={t("avgViews")} type="number" min={0} value={x.avg_views ?? ""} className={input} onChange={(e) => setA((xs) => xs.map((y, j) => (j === i ? { ...y, avg_views: e.target.value === "" ? null : Math.max(0, Math.round(Number(e.target.value))) } : y)))} />
            <input aria-label={t("engagement")} placeholder={t("engagement")} type="number" min={0} max={100} step="0.1" value={x.engagement ?? ""} className={input} onChange={(e) => setA((xs) => xs.map((y, j) => (j === i ? { ...y, engagement: e.target.value === "" ? null : Math.min(100, Math.max(0, Number(e.target.value))) } : y)))} />
            <button type="button" className="text-xs text-ink-soft underline" onClick={() => setA((xs) => xs.filter((_, j) => j !== i))}>{t("remove")}</button>
          </div>
        ))}
        <button type="button" className="justify-self-start rounded-full px-3 py-1.5 text-sm font-semibold ring-1 ring-line" onClick={() => setA((xs) => [...xs, { network: "instagram", handle: "", followers: 0, avg_views: null, engagement: null }])}>+ {t("network")}</button>
      </fieldset>
      <fieldset className="grid gap-2">
        <legend className="font-semibold">{t("rates")}</legend>
        {r.map((x, i) => (
          <div key={i} className="grid grid-cols-[1.5fr_1fr_auto] gap-2 [&>*]:min-w-0">
            <input aria-label={t("deliverable")} placeholder={t("deliverable")} value={x.deliverable} maxLength={80} className={input} onChange={(e) => setR((xs) => xs.map((y, j) => (j === i ? { ...y, deliverable: e.target.value } : y)))} />
            <input aria-label={t("price")} placeholder={t("price")} type="number" min={0} value={x.price / 100} className={input} onChange={(e) => setR((xs) => xs.map((y, j) => (j === i ? { ...y, price: Math.max(0, Math.round(Number(e.target.value) * 100) || 0) } : y)))} />
            <button type="button" className="text-xs text-ink-soft underline" onClick={() => setR((xs) => xs.filter((_, j) => j !== i))}>{t("remove")}</button>
          </div>
        ))}
        <button type="button" className="justify-self-start rounded-full px-3 py-1.5 text-sm font-semibold ring-1 ring-line" onClick={() => setR((xs) => [...xs, { deliverable: "", price: 0 }])}>+ {t("deliverable")}</button>
      </fieldset>
    </div>
  );
}
