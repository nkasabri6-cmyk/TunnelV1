"use client";
import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { computePrice, numberLocale, shekel, withVat, type OfferingConfig, type Selections } from "@/lib/domain/pricing";

type Lang = "he" | "ar" | "en";
const pick = (l: { he: string; ar?: string; en?: string }, locale: string) => l[locale as Lang] || l.he;

export function initialSelection(config: OfferingConfig): Selections {
  const options: Record<string, string | number | boolean> = {};
  for (const o of config.options) {
    if (o.type === "select" && o.required) options[o.key] = o.choices[0]?.value ?? "";
    if (o.type === "number" && o.required) options[o.key] = o.min;
  }
  const d = config.pricing.dimensions;
  return { quantity: config.pricing.quantity.presets?.[0] ?? config.pricing.quantity.min, width: d?.min_w, height: d?.min_h,
    ...(config.pricing.unit === "box" ? { depth: d?.min_d } : {}), options };
}

/** Live configurator. Price here is a preview; the server recomputes with compute_price() on order. */
export function Configurator({
  config, leadDays, vatExempt, onChange, compact = false, children, quantityLabel,
}: {
  quantityLabel?: string; config: OfferingConfig; leadDays: number; vatExempt: boolean; onChange?: (s: Selections, total: number | null) => void;
  compact?: boolean; children?: (s: Selections, ok: boolean) => React.ReactNode;
}) {
  const t = useTranslations("configurator");
  const locale = useLocale();
  const [sel, setSel] = useState<Selections>(() => initialSelection(config));
  const result = useMemo(() => computePrice(config, sel, leadDays), [config, sel, leadDays]);
  const p = config.pricing;

  const update = (next: Selections) => {
    setSel(next);
    const r = computePrice(config, next, leadDays);
    onChange?.(next, r.ok ? r.total : null);
  };
  const setOpt = (k: string, v: string | number | boolean | undefined) => {
    const options = { ...(sel.options ?? {}) };
    if (v === undefined || v === "") delete options[k]; else options[k] = v;
    update({ ...sel, options });
  };
  const errs = result.ok ? [] : result.errors;
  const err = (k: string) => errs.includes(k);
  const chip = (active: boolean) =>
    `inline-flex min-h-10 items-center rounded-[var(--radius-chip)] border px-4 text-[0.95rem] transition-colors ${
      active ? "border-ink bg-ink text-paper" : "border-line bg-paper hover:border-ink"}`;

  if (p.mode === "quote") {
    return <div className="grid gap-3">{children?.(sel, false)}</div>;
  }

  return (
    <div className={`grid ${compact ? "gap-5" : "gap-7"}`}>
      {/* quantity */}
      <fieldset className="grid gap-2.5">
        <legend className="mb-1 font-semibold">{quantityLabel ?? t("quantity")}</legend>
        {p.quantity.max > p.quantity.min && (
          <div className="flex flex-wrap items-center gap-2">
            {(p.quantity.presets ?? []).map((q) => (
              <button key={q} type="button" className={chip(sel.quantity === q)} aria-pressed={sel.quantity === q} onClick={() => update({ ...sel, quantity: q })}>
                {q.toLocaleString(numberLocale(locale))}
              </button>
            ))}
            <label className="inline-flex items-center gap-2">
              <span className="sr-only">{t("customQuantity")}</span>
              <input type="number" inputMode="numeric" min={p.quantity.min} max={p.quantity.max} step={p.quantity.step}
                value={sel.quantity ?? ""} onChange={(e) => update({ ...sel, quantity: e.target.value === "" ? undefined : Number(e.target.value) })}
                aria-invalid={err("quantity")} dir="ltr"
                className="h-10 w-28 rounded-[var(--radius-field)] border border-line bg-sheet px-3 text-center aria-[invalid=true]:border-bad" />
            </label>
          </div>
        )}
        {p.quantity.max === p.quantity.min && <p className="text-ink-soft">{p.quantity.min}</p>}
        {err("quantity") && <p className="text-sm text-bad">{t("quantityHint", { min: p.quantity.min, max: p.quantity.max, step: p.quantity.step })}</p>}
      </fieldset>

      {/* dimensions */}
      {p.unit !== "piece" && p.dimensions && (
        <fieldset className="grid gap-2.5">
          <legend className="mb-1 font-semibold">{t("size")}</legend>
          <div className="flex flex-wrap items-end gap-3" dir="ltr">
            {((p.unit === "box" ? ["width", "height", "depth"] : p.unit === "sqm" ? ["width", "height"] : ["width"]) as ("width" | "height" | "depth")[]).map((dim) => (
              <label key={dim} className="grid gap-1 text-sm">
                <span>{t(dim)} ({t("cm")})</span>
                <input type="number" inputMode="decimal" value={sel[dim] ?? ""} aria-invalid={err(dim)}
                  min={dim === "width" ? p.dimensions!.min_w : dim === "height" ? p.dimensions!.min_h : p.dimensions!.min_d} max={dim === "width" ? p.dimensions!.max_w : dim === "height" ? p.dimensions!.max_h : p.dimensions!.max_d}
                  onChange={(e) => update({ ...sel, [dim]: e.target.value === "" ? undefined : Number(e.target.value) })}
                  className="h-10 w-28 rounded-[var(--radius-field)] border border-line bg-sheet px-3 text-center aria-[invalid=true]:border-bad" />
              </label>
            ))}
          </div>
          {(err("width") || err("height")) && (
            <p className="text-sm text-bad">{t("sizeHint", { w1: p.dimensions.min_w, w2: p.dimensions.max_w, h1: p.dimensions.min_h, h2: p.dimensions.max_h })}</p>
          )}
          {err("depth") && <p className="text-sm text-bad">{t("depthHint", { d1: p.dimensions.min_d ?? 0, d2: p.dimensions.max_d ?? 0 })}</p>}
          {p.unit === "box" && <p className="text-xs text-ink-soft">{t("boxNote")}</p>}
        </fieldset>
      )}

      {/* options */}
      {config.options.map((o) => {
        const v = sel.options?.[o.key];
        const bad = err(`option:${o.key}`) || err(`rule:${o.key}`);
        if (o.type === "select") {
          return (
            <fieldset key={o.key} className="grid gap-2.5">
              <legend className="mb-1 font-semibold">{pick(o.label, locale)}{!o.required && <span className="ms-2 text-sm font-normal text-ink-soft">{t("optional")}</span>}</legend>
              <div className="flex flex-wrap gap-2">
                {!o.required && (
                  <button type="button" className={chip(v === undefined)} aria-pressed={v === undefined} onClick={() => setOpt(o.key, undefined)}>{t("none")}</button>
                )}
                {o.choices.map((c) => (
                  <button key={c.value} type="button" className={chip(v === c.value)} aria-pressed={v === c.value} onClick={() => setOpt(o.key, c.value)}>
                    {pick(c.label, locale)}
                  </button>
                ))}
              </div>
              {bad && <p className="text-sm text-bad">{err(`rule:${o.key}`) ? t("ruleConflict") : t("pickOne")}</p>}
            </fieldset>
          );
        }
        if (o.type === "boolean") {
          return (
            <label key={o.key} className="flex cursor-pointer items-center gap-3">
              <input type="checkbox" checked={v === true} onChange={(e) => setOpt(o.key, e.target.checked ? true : undefined)} className="size-5 accent-tunnel" />
              <span className="font-semibold">{pick(o.label, locale)}</span>
              {bad && <span className="text-sm text-bad">{t("ruleConflict")}</span>}
            </label>
          );
        }
        return (
          <label key={o.key} className="grid gap-1.5">
            <span className="font-semibold">{pick(o.label, locale)}</span>
            <input type="number" min={o.min} max={o.max} step={o.step} value={(v as number | undefined) ?? ""} dir="ltr" aria-invalid={bad}
              onChange={(e) => setOpt(o.key, e.target.value === "" ? undefined : Number(e.target.value))}
              className="h-10 w-32 rounded-[var(--radius-field)] border border-line bg-sheet px-3 text-center aria-[invalid=true]:border-bad" />
            {bad && <span className="text-sm text-bad">{err(`rule:${o.key}`) ? t("ruleConflict") : t("numberHint", { min: o.min, max: o.max, step: o.step })}</span>}
          </label>
        );
      })}

      {/* price */}
      <div className="grid gap-1 rounded-[16px] bg-cream p-4 text-ink" aria-live="polite">
        {result.ok ? (
          <>
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm text-ink-soft">{vatExempt ? t("totalExempt") : t("totalBeforeVat")}</span>
              <span className="text-3xl font-extrabold" dir="ltr">{shekel(result.total, locale)}</span>
            </div>
            {!vatExempt && (
              <div className="flex justify-between text-sm text-ink-soft">
                <span>{t("withVat")}</span><span dir="ltr">{shekel(withVat(result.total, false), locale)}</span>
              </div>
            )}
            <div className="flex justify-between text-sm text-ink-soft">
              <span>{t("leadTime")}</span><span>{t("days", { count: result.lead_days })}</span>
            </div>
          </>
        ) : (
          <p className="text-ink-soft">{err("formula") ? t("formulaError") : t("fixToPrice")}</p>
        )}
      </div>
      {children?.(sel, result.ok)}
    </div>
  );
}
