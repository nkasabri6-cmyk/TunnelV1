"use client";
import { useMemo, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { saveOffering, setOfferingStatus } from "@/lib/actions/catalog";
import { computePrice, offeringConfigSchema, shekel, type OfferingConfig } from "@/lib/domain/pricing";
import type { OfferingInput } from "@/lib/domain/offering-input";
import { Button } from "@/components/ui/button";
import { Notice, StatusPill } from "@/components/ui/notice";
import { Configurator, initialSelection } from "./configurator";

type Opt = OfferingConfig["options"][number];
type Choice = Extract<Opt, { type: "select" }>["choices"][number];
type Effect = NonNullable<Choice["price"]>;
type Category = { id: string; label: string };

const input = "h-10 w-full rounded-[var(--radius-field)] border border-line bg-sheet px-3 focus:border-tunnel focus:outline-none";
const small = "h-9 rounded-[var(--radius-field)] border border-line bg-sheet px-2 focus:border-tunnel focus:outline-none";
const toShekel = (a: number | undefined) => (a === undefined ? "" : String(+(a / 100).toFixed(4)));
const toAgorot = (s: string) => (s.trim() === "" ? undefined : Math.round(Number(s) * 10000) / 100);

function nextKey(prefix: string, taken: string[]) {
  let i = taken.length + 1;
  while (taken.includes(`${prefix}${i}`)) i++;
  return `${prefix}${i}`;
}

export function OfferingEditor({
  initial, status, categories, orgSlug, vendorApproved, vatExempt,
}: {
  initial: OfferingInput; status: "draft" | "published" | "archived"; categories: Category[]; orgSlug: string; vendorApproved: boolean; vatExempt: boolean;
}) {
  const t = useTranslations("catalog");
  const te = useTranslations("errors");
  const locale = useLocale();
  const [o, setO] = useState<OfferingInput>(initial);
  const [cur, setCur] = useState(status);
  const [msg, setMsg] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const [previewKey, setPreviewKey] = useState(0);
  const cfg = o.config;
  const valid = useMemo(() => offeringConfigSchema.safeParse(cfg), [cfg]);
  const setCfg = (c: OfferingConfig) => setO({ ...o, config: c });
  const setPricing = (p: Partial<OfferingConfig["pricing"]>) => setCfg({ ...cfg, pricing: { ...cfg.pricing, ...p } });
  const setOption = (i: number, next: Opt) => setCfg({ ...cfg, options: cfg.options.map((x, j) => (j === i ? next : x)) });
  const lbl = (l: { he: string; ar?: string; en?: string }) => (l as Record<string, string>)[locale] || l.he;

  const errorText = (k?: string, detail?: string) =>
    k === "notApproved" ? t("notApproved") : k ? `${te(k in { slugTaken: 1, forbidden: 1, validation: 1, generic: 1 } ? k : "generic")}${detail ? ` (${detail})` : ""}` : "";

  const save = (after?: () => Promise<void>) =>
    start(async () => {
      const r = await saveOffering(o);
      if (r?.error) return setMsg({ tone: "bad", text: errorText(r.error, r.detail) });
      setPreviewKey((k) => k + 1);
      if (after) await after(); else setMsg({ tone: "ok", text: t("saved") });
    });
  const changeStatus = (s: "draft" | "published" | "archived") =>
    save(async () => {
      const r = await setOfferingStatus(o.id, s);
      if (r?.error) setMsg({ tone: "bad", text: errorText(r.error) });
      else { setCur(s); setMsg({ tone: "ok", text: t(s === "published" ? "publishedMsg" : "unpublishedMsg") }); }
    });

  const effectEditor = (eff: Effect | undefined, onChange: (e: Effect | undefined) => void) => (
    <span className="flex flex-wrap items-center gap-1.5">
      <select className={small} value={eff?.mode ?? ""} aria-label={t("priceEffect")}
        onChange={(e) => onChange(e.target.value ? { mode: e.target.value as Effect["mode"], amount: eff?.amount ?? 0 } : undefined)}>
        <option value="">{t("effect_none")}</option>
        {(["per_unit", "fixed", "percent", "per_unit_per_value", "fixed_per_value"] as const).map((m) => <option key={m} value={m}>{t(`effect_${m}`)}</option>)}
      </select>
      {eff && (
        <input className={`${small} w-24`} type="number" step="any" dir="ltr" aria-label={t("amount")}
          value={eff.mode === "percent" ? eff.amount : toShekel(eff.amount)}
          onChange={(e) => onChange({ ...eff, amount: eff.mode === "percent" ? Number(e.target.value) : toAgorot(e.target.value) ?? 0 })} />
      )}
      {eff && <span className="text-sm text-ink-soft">{eff.mode === "percent" ? "%" : "₪"}</span>}
    </span>
  );

  const l10nInputs = (label: { he: string; ar?: string; en?: string }, onChange: (l: { he: string; ar?: string; en?: string }) => void) => (
    <span className="grid gap-1.5 sm:grid-cols-3">
      {(["he", "ar", "en"] as const).map((l) => (
        <input key={l} className={small} lang={l} dir={l === "en" ? "ltr" : "rtl"} placeholder={t(`lang_${l}`)} aria-label={t(`lang_${l}`)}
          value={label[l] ?? ""} onChange={(e) => onChange({ ...label, [l]: e.target.value })} required={l === "he"} />
      ))}
    </span>
  );

  const selectOptions = cfg.options.filter((x): x is Extract<Opt, { type: "select" }> => x.type === "select");

  return (
    <div className="grid gap-10 xl:grid-cols-[minmax(0,1.35fr)_minmax(340px,1fr)]">
      <div className="grid gap-12">
        <div className="flex flex-wrap items-center gap-3">
          <StatusPill status={cur === "published" ? "approved" : cur === "archived" ? "rejected" : "pending"}>{t(`status_${cur}`)}</StatusPill>
          <div className="ms-auto flex flex-wrap gap-2">
            <Button variant="quiet" disabled={pending || !valid.success} onClick={() => save()}>{t("save")}</Button>
            {cur !== "published" ? (
              <Button disabled={pending || !valid.success || !vendorApproved} onClick={() => changeStatus("published")}>{t("publish")}</Button>
            ) : (
              <Button variant="ghost" disabled={pending} onClick={() => changeStatus("draft")}>{t("unpublish")}</Button>
            )}
          </div>
        </div>
        {!vendorApproved && <Notice tone="warn">{t("notApproved")} <Link href={`/app/${orgSlug}/sell`} className="font-semibold underline">{t("toApplication")}</Link></Notice>}
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
        {!valid.success && <Notice tone="bad">{t("configInvalid")}: {valid.error.issues.slice(0, 2).map((i) => i.path.join(".")).join(", ")}</Notice>}

        {/* Basics */}
        <section className="grid gap-4">
          <h2 className="text-2xl font-extrabold">{t("basics")}</h2>
          <label className="grid gap-1.5"><span className="font-semibold">{t("title")}</span>
            <input className={input} value={o.title} maxLength={140} onChange={(e) => setO({ ...o, title: e.target.value })} /></label>
          <label className="grid gap-1.5"><span className="font-semibold">{t("summary")}</span>
            <input className={input} value={o.summary} maxLength={300} onChange={(e) => setO({ ...o, summary: e.target.value })} /></label>
          <label className="grid gap-1.5"><span className="font-semibold">{t("description")}</span>
            <textarea className={`${input} h-32 py-2`} value={o.description} maxLength={8000} onChange={(e) => setO({ ...o, description: e.target.value })} /></label>
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="grid gap-1.5"><span className="font-semibold">{t("category")}</span>
              <select className={input} value={o.category_id} onChange={(e) => setO({ ...o, category_id: e.target.value })}>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select></label>
            <label className="grid gap-1.5"><span className="font-semibold">{t("kind")}</span>
              <select className={input} value={o.kind} onChange={(e) => setO({ ...o, kind: e.target.value as OfferingInput["kind"] })}>
                {(["physical", "digital", "custom", "service", "package", "subscription"] as const).map((k) => <option key={k} value={k}>{t(`kind_${k}`)}</option>)}
              </select></label>
            <label className="grid gap-1.5"><span className="font-semibold">{t("leadTime")}</span>
              <input className={input} type="number" min={1} max={365} dir="ltr" value={o.lead_time_days}
                onChange={(e) => setO({ ...o, lead_time_days: Number(e.target.value) || 1 })} /></label>
          </div>
          <label className="grid gap-1.5"><span className="font-semibold">{t("slug")}</span>
            <input className={input} dir="ltr" value={o.slug} onChange={(e) => setO({ ...o, slug: e.target.value.toLowerCase() })} />
            <span className="text-sm text-ink-soft">{t("slugHint")}</span></label>
          <fieldset className="flex flex-wrap items-center gap-5">
            <legend className="mb-2 font-semibold">{t("fulfillment")}</legend>
            {(["pickup", "shipping", "digital"] as const).map((f) => (
              <label key={f} className="flex items-center gap-2">
                <input type="checkbox" className="size-5 accent-tunnel" checked={o.fulfillment[f]}
                  onChange={(e) => setO({ ...o, fulfillment: { ...o.fulfillment, [f]: e.target.checked } })} />{t(`fulfill_${f}`)}
              </label>
            ))}
            {o.fulfillment.shipping && (
              <label className="flex items-center gap-2">{t("shippingFee")}
                <input className={`${small} w-24`} type="number" min={0} step="any" dir="ltr" value={toShekel(o.shipping_fee)}
                  onChange={(e) => setO({ ...o, shipping_fee: Math.round(toAgorot(e.target.value) ?? 0) })} /> ₪</label>
            )}
          </fieldset>
        </section>

        {/* Pricing */}
        <section className="grid gap-4">
          <h2 className="text-2xl font-extrabold">{t("pricing")}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1.5"><span className="font-semibold">{t("pricingMode")}</span>
              <select className={input} value={cfg.pricing.mode} onChange={(e) => setPricing({ mode: e.target.value as OfferingConfig["pricing"]["mode"] })}>
                {(["configurable", "fixed", "quote"] as const).map((m) => <option key={m} value={m}>{t(`mode_${m}`)}</option>)}
              </select></label>
            {cfg.pricing.mode !== "quote" && (
              <label className="grid gap-1.5"><span className="font-semibold">{t("unit")}</span>
                <select className={input} value={cfg.pricing.unit} onChange={(e) => {
                  const unit = e.target.value as OfferingConfig["pricing"]["unit"];
                  const dims = cfg.pricing.dimensions ?? { min_w: 10, max_w: 500, min_h: 10, max_h: 300 };
                  setPricing({ unit, dimensions: unit === "piece" ? undefined : unit === "box" ? { min_d: 2, max_d: 100, ...dims } : dims });
                }}>
                  {(["piece", "sqm", "lm", "box"] as const).map((u) => <option key={u} value={u}>{t(`unit_${u}`)}</option>)}
                </select></label>
            )}
          </div>
          {cfg.pricing.mode === "quote" && <p className="text-ink-soft">{t("quoteNote")}</p>}
          {cfg.pricing.mode !== "quote" && (
            <>
              <div className="grid gap-4 sm:grid-cols-4">
                {(["min", "max", "step"] as const).map((k) => (
                  <label key={k} className="grid gap-1.5"><span className="text-sm font-semibold">{t(`qty_${k}`)}</span>
                    <input className={input} type="number" min={1} dir="ltr" value={cfg.pricing.quantity[k]}
                      onChange={(e) => setPricing({ quantity: { ...cfg.pricing.quantity, [k]: Math.max(1, Math.round(Number(e.target.value) || 1)) } })} /></label>
                ))}
                <label className="grid gap-1.5"><span className="text-sm font-semibold">{t("qty_presets")}</span>
                  <input className={input} dir="ltr" placeholder="100, 250, 500" value={(cfg.pricing.quantity.presets ?? []).join(", ")}
                    onChange={(e) => setPricing({ quantity: { ...cfg.pricing.quantity, presets: e.target.value.split(/[,\s]+/).map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 12) } })} /></label>
              </div>
              {cfg.pricing.unit !== "piece" && cfg.pricing.dimensions && (
                <div className="grid gap-4 sm:grid-cols-4">
                  {(["min_w", "max_w", ...(cfg.pricing.unit === "sqm" || cfg.pricing.unit === "box" ? ["min_h", "max_h"] : []), ...(cfg.pricing.unit === "box" ? ["min_d", "max_d"] : [])] as const).map((k) => (
                    <label key={k} className="grid gap-1.5"><span className="text-sm font-semibold">{t(`dim_${k}`)}</span>
                      <input className={input} type="number" min={1} dir="ltr" value={cfg.pricing.dimensions![k as "min_w"]}
                        onChange={(e) => setPricing({ dimensions: { ...cfg.pricing.dimensions!, [k]: Number(e.target.value) || 1 } })} /></label>
                  ))}
                </div>
              )}
              <div className="grid gap-2">
                <span className="font-semibold">{t("tiers")}</span>
                <span className="text-sm text-ink-soft">{t(cfg.pricing.unit === "piece" ? "tiersHint" : "tiersHintArea")}</span>
                <label className="grid max-w-xl gap-1.5" data-testid="formula"><span className="text-sm font-semibold">{t("formula")}</span>
                  <input className={input} dir="ltr" maxLength={300} placeholder="max(qty * 12, 30000)" value={cfg.pricing.formula ?? ""}
                    onChange={(e) => setPricing({ formula: e.target.value.trim() ? e.target.value : undefined })} />
                  <span className="text-xs text-ink-soft">{t("formulaHint")}</span>
                  {cfg.pricing.formula && (() => {
                    const r = computePrice({ ...cfg, pricing: { ...cfg.pricing } }, initialSelection(cfg));
                    const bad = !r.ok && r.errors.includes("formula");
                    return <span role="status" className={`text-sm font-semibold ${bad ? "text-bad" : "text-ok"}`}>{bad ? t("formulaBad") : r.ok ? t("formulaOk", { price: shekel(r.total, locale) }) : t("formulaOk", { price: "—" })}</span>;
                  })()}
                </label>
                <table className="w-full max-w-xl text-sm">
                  <thead><tr className="text-start text-ink-soft"><th className="p-1 text-start font-medium">{t("fromQty")}</th><th className="p-1 text-start font-medium">{t("unitPrice")}</th><th /></tr></thead>
                  <tbody>
                    {cfg.pricing.tiers.map((tier, i) => (
                      <tr key={i}>
                        <td className="p-1"><input className={`${small} w-28`} type="number" step="any" min={0} dir="ltr" value={tier.min_qty}
                          onChange={(e) => setPricing({ tiers: cfg.pricing.tiers.map((x, j) => (j === i ? { ...x, min_qty: Number(e.target.value) } : x)) })} /></td>
                        <td className="p-1"><input className={`${small} w-28`} type="number" step="any" min={0} dir="ltr" value={toShekel(tier.unit_price)}
                          onChange={(e) => setPricing({ tiers: cfg.pricing.tiers.map((x, j) => (j === i ? { ...x, unit_price: toAgorot(e.target.value) ?? 0 } : x)) })} /> ₪</td>
                        <td className="p-1"><Button variant="danger" size="sm" onClick={() => setPricing({ tiers: cfg.pricing.tiers.filter((_, j) => j !== i) })}>{t("remove")}</Button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <Button variant="quiet" size="sm" className="justify-self-start"
                  onClick={() => setPricing({ tiers: [...cfg.pricing.tiers, { min_qty: (cfg.pricing.tiers.at(-1)?.min_qty ?? 0) * 2 || cfg.pricing.quantity.min, unit_price: cfg.pricing.tiers.at(-1)?.unit_price ?? 100 }] })}>
                  + {t("addTier")}
                </Button>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                {cfg.pricing.tiers.length === 0 && (
                  <label className="grid gap-1.5"><span className="text-sm font-semibold">{t("basePrice")}</span>
                    <input className={input} type="number" step="any" min={0} dir="ltr" value={toShekel(cfg.pricing.base_price)}
                      onChange={(e) => setPricing({ base_price: toAgorot(e.target.value) })} /></label>
                )}
                <label className="grid gap-1.5"><span className="text-sm font-semibold">{t("setupFee")}</span>
                  <input className={input} type="number" step="any" min={0} dir="ltr" value={toShekel(cfg.pricing.setup_fee)}
                    onChange={(e) => setPricing({ setup_fee: Math.round(toAgorot(e.target.value) ?? 0) })} /></label>
                <label className="grid gap-1.5"><span className="text-sm font-semibold">{t("minTotal")}</span>
                  <input className={input} type="number" step="any" min={0} dir="ltr" value={toShekel(cfg.pricing.min_total)}
                    onChange={(e) => setPricing({ min_total: Math.round(toAgorot(e.target.value) ?? 0) })} /></label>
              </div>
              <p className="text-sm text-ink-soft">{vatExempt ? t("pricesExempt") : t("pricesBeforeVat")}</p>
            </>
          )}
        </section>

        {/* Options */}
        {cfg.pricing.mode !== "quote" && (
          <section className="grid gap-5">
            <div>
              <h2 className="text-2xl font-extrabold">{t("options")}</h2>
              <p className="mt-1 text-sm text-ink-soft">{t("optionsHint")}</p>
            </div>
            {cfg.options.map((op, i) => (
              <div key={op.key} className="grid gap-3 rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold">{lbl(op.label) || t("newOption")}</span>
                  <span className="text-sm text-ink-soft">· {t(`type_${op.type}`)}</span>
                  <span className="ms-auto flex gap-1">
                    <Button variant="ghost" size="sm" disabled={i === 0} aria-label={t("moveUp")}
                      onClick={() => { const a = [...cfg.options]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; setCfg({ ...cfg, options: a }); }}>↑</Button>
                    <Button variant="danger" size="sm" onClick={() => setCfg({ ...cfg, options: cfg.options.filter((_, j) => j !== i),
                      rules: cfg.rules.filter((r) => !(op.key in r.when) && !(op.key in r.forbid)) })}>{t("remove")}</Button>
                  </span>
                </div>
                {l10nInputs(op.label, (label) => setOption(i, { ...op, label }))}
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" className="size-4 accent-tunnel" checked={op.required} onChange={(e) => setOption(i, { ...op, required: e.target.checked })} />
                  {t("required")}
                </label>
                {op.type === "select" && (
                  <div className="grid gap-2">
                    {op.choices.map((c, ci) => (
                      <div key={c.value} className="grid gap-2 border-t border-line pt-2 lg:grid-cols-[1fr_auto]">
                        {l10nInputs(c.label, (label) => setOption(i, { ...op, choices: op.choices.map((x, k) => (k === ci ? { ...x, label } : x)) }))}
                        <span className="flex flex-wrap items-center gap-2">
                          {effectEditor(c.price, (price) => setOption(i, { ...op, choices: op.choices.map((x, k) => (k === ci ? { ...x, price } : x)) }))}
                          <label className="flex items-center gap-1 text-sm">{t("leadDays")}
                            <input className={`${small} w-16`} type="number" dir="ltr" value={c.lead_days ?? 0}
                              onChange={(e) => setOption(i, { ...op, choices: op.choices.map((x, k) => (k === ci ? { ...x, lead_days: Number(e.target.value) || undefined } : x)) })} /></label>
                          <Button variant="danger" size="sm" disabled={op.choices.length === 1}
                            onClick={() => setOption(i, { ...op, choices: op.choices.filter((_, k) => k !== ci) })}>×</Button>
                        </span>
                      </div>
                    ))}
                    <Button variant="quiet" size="sm" className="justify-self-start"
                      onClick={() => setOption(i, { ...op, choices: [...op.choices, { value: nextKey("c", op.choices.map((x) => x.value)), label: { he: "" } }] })}>
                      + {t("addChoice")}
                    </Button>
                  </div>
                )}
                {op.type === "boolean" && (
                  <span className="flex flex-wrap items-center gap-3">
                    {effectEditor(op.price, (price) => setOption(i, { ...op, price }))}
                    <label className="flex items-center gap-1 text-sm">{t("leadDays")}
                      <input className={`${small} w-16`} type="number" dir="ltr" value={op.lead_days ?? 0}
                        onChange={(e) => setOption(i, { ...op, lead_days: Number(e.target.value) || undefined })} /></label>
                  </span>
                )}
                {op.type === "number" && (
                  <span className="flex flex-wrap items-center gap-3">
                    {(["min", "max", "step"] as const).map((k) => (
                      <label key={k} className="flex items-center gap-1 text-sm">{t(`qty_${k}`)}
                        <input className={`${small} w-20`} type="number" dir="ltr" value={op[k]} onChange={(e) => setOption(i, { ...op, [k]: Number(e.target.value) })} /></label>
                    ))}
                    {effectEditor(op.price, (price) => setOption(i, { ...op, price }))}
                  </span>
                )}
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              {(["select", "boolean", "number"] as const).map((type) => (
                <Button key={type} variant="quiet" size="sm" onClick={() => {
                  const key = nextKey("opt", cfg.options.map((x) => x.key));
                  const base = { key, label: { he: "" }, required: type === "select" };
                  const next: Opt = type === "select" ? { ...base, type, choices: [{ value: "c1", label: { he: "" } }] }
                    : type === "boolean" ? { ...base, type } : { ...base, type, required: true, min: 1, max: 10, step: 1 };
                  setCfg({ ...cfg, options: [...cfg.options, next] });
                }}>+ {t(`type_${type}`)}</Button>
              ))}
            </div>

            {/* Rules */}
            {selectOptions.length >= 1 && cfg.options.length >= 2 && (
              <div className="grid gap-3">
                <h3 className="text-lg font-bold">{t("rules")}</h3>
                <p className="text-sm text-ink-soft">{t("rulesHint")}</p>
                {cfg.rules.map((r, ri) => {
                  const [wk, wv] = Object.entries(r.when)[0] ?? ["", ""];
                  const [fk, fv] = Object.entries(r.forbid)[0] ?? ["", []];
                  const fOpt = cfg.options.find((x) => x.key === fk);
                  return (
                    <div key={ri} className="flex flex-wrap items-center gap-2 text-sm">
                      <span>{t("ruleWhen")}</span>
                      <select className={small} value={`${wk}=${wv}`} onChange={(e) => {
                        const [k, v] = e.target.value.split("=");
                        setCfg({ ...cfg, rules: cfg.rules.map((x, j) => (j === ri ? { ...x, when: { [k]: v } } : x)) });
                      }}>
                        {selectOptions.flatMap((so) => so.choices.map((c) => <option key={`${so.key}=${c.value}`} value={`${so.key}=${c.value}`}>{lbl(so.label)}: {lbl(c.label)}</option>))}
                      </select>
                      <span>{t("ruleForbid")}</span>
                      <select className={small} value={fk} onChange={(e) => {
                        const target = cfg.options.find((x) => x.key === e.target.value)!;
                        const forbidVal = target.type === "boolean" ? [true] : target.type === "select" ? [target.choices[0].value] : [target.min];
                        setCfg({ ...cfg, rules: cfg.rules.map((x, j) => (j === ri ? { ...x, forbid: { [target.key]: forbidVal } } : x)) });
                      }}>
                        {cfg.options.filter((x) => x.key !== wk).map((x) => <option key={x.key} value={x.key}>{lbl(x.label)}</option>)}
                      </select>
                      {fOpt?.type === "select" && (
                        <select className={small} value={String(fv[0])} onChange={(e) =>
                          setCfg({ ...cfg, rules: cfg.rules.map((x, j) => (j === ri ? { ...x, forbid: { [fk]: [e.target.value] } } : x)) })}>
                          {fOpt.choices.map((c) => <option key={c.value} value={c.value}>{lbl(c.label)}</option>)}
                        </select>
                      )}
                      {fOpt?.type === "number" && (
                        <input className={`${small} w-40`} dir="ltr" value={(fv as number[]).join(", ")} aria-label={t("ruleValues")}
                          onChange={(e) => setCfg({ ...cfg, rules: cfg.rules.map((x, j) => (j === ri ? { ...x, forbid: { [fk]: e.target.value.split(/[,\s]+/).map(Number).filter(Number.isFinite) } } : x)) })} />
                      )}
                      <Button variant="danger" size="sm" onClick={() => setCfg({ ...cfg, rules: cfg.rules.filter((_, j) => j !== ri) })}>×</Button>
                    </div>
                  );
                })}
                <Button variant="quiet" size="sm" className="justify-self-start" onClick={() => {
                  const w = selectOptions[0]; const f = cfg.options.find((x) => x.key !== w.key)!;
                  const forbidVal = f.type === "boolean" ? [true] : f.type === "select" ? [f.choices[0].value] : [f.min];
                  setCfg({ ...cfg, rules: [...cfg.rules, { when: { [w.key]: w.choices[0].value }, forbid: { [f.key]: forbidVal } }] });
                }}>+ {t("addRule")}</Button>
              </div>
            )}
          </section>
        )}

        {/* Translations */}
        <section className="grid gap-4">
          <h2 className="text-2xl font-extrabold">{t("translations")}</h2>
          <p className="text-sm text-ink-soft">{t("translationsHint")}</p>
          {(["ar", "en"] as const).map((l) => (
            <div key={l} className="grid gap-2 sm:grid-cols-2">
              <input className={input} lang={l} dir={l === "en" ? "ltr" : "rtl"} placeholder={`${t("title")} · ${t(`lang_${l}`)}`} value={o.translations[l]?.title ?? ""}
                onChange={(e) => setO({ ...o, translations: { ...o.translations, [l]: { ...o.translations[l], title: e.target.value } } })} />
              <input className={input} lang={l} dir={l === "en" ? "ltr" : "rtl"} placeholder={`${t("summary")} · ${t(`lang_${l}`)}`} value={o.translations[l]?.summary ?? ""}
                onChange={(e) => setO({ ...o, translations: { ...o.translations, [l]: { ...o.translations[l], summary: e.target.value } } })} />
            </div>
          ))}
        </section>
      </div>

      {/* Live preview */}
      <aside className="xl:sticky xl:top-8 xl:self-start">
        <div className="rounded-[var(--radius-panel)] border-2 border-ink p-5">
          <p className="text-sm font-semibold text-ink-soft">{t("preview")}</p>
          <p className="mb-5 mt-1 text-2xl font-extrabold">{o.title}</p>
          {valid.success ? (
            <Configurator key={`${previewKey}-${JSON.stringify(cfg).length}`} config={valid.data} leadDays={o.lead_time_days} vatExempt={vatExempt} compact />
          ) : <p className="text-ink-soft">{t("configInvalid")}</p>}
        </div>
      </aside>
    </div>
  );
}
