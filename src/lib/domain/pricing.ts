/**
 * TUNNEL pricing engine — TypeScript mirror of public.compute_price() in the database.
 *
 * The DATABASE is the source of truth (orders are priced server-side by SQL). This mirror powers the
 * live configurator. Both implementations run the same fixtures (tests/pricing-fixtures.json), so a
 * change to one without the other fails CI.
 *
 * Money is in agorot (1 ₪ = 100). Per-unit prices may be fractional agorot (e.g. 18.5 per card);
 * the final total is rounded half-up to whole agorot once, at the end.
 */
import { z } from "zod";
import { evalFormula } from "./formula";

export type L10n = { he: string; ar?: string; en?: string };

const l10n = z.object({ he: z.string().min(1).max(120), ar: z.string().max(120).optional(), en: z.string().max(120).optional() });

const priceEffect = z.object({
  mode: z.enum(["per_unit", "fixed", "percent", "per_unit_per_value", "fixed_per_value"]),
  amount: z.number().min(-100000000).max(100000000),
});

const choice = z.object({
  value: z.string().regex(/^[a-z0-9_-]{1,40}$/),
  label: l10n,
  price: priceEffect.optional(),
  lead_days: z.number().int().min(-30).max(90).optional(),
});

const option = z.discriminatedUnion("type", [
  z.object({
    key: z.string().regex(/^[a-z0-9_]{1,40}$/), type: z.literal("select"), label: l10n, required: z.boolean().default(true),
    choices: z.array(choice).min(1).max(40),
  }),
  z.object({
    key: z.string().regex(/^[a-z0-9_]{1,40}$/), type: z.literal("boolean"), label: l10n, required: z.boolean().default(false),
    price: priceEffect.optional(), lead_days: z.number().int().min(-30).max(90).optional(),
  }),
  z.object({
    key: z.string().regex(/^[a-z0-9_]{1,40}$/), type: z.literal("number"), label: l10n, required: z.boolean().default(true),
    min: z.number(), max: z.number(), step: z.number().positive().default(1), price: priceEffect.optional(),
  }),
]);

const tier = z.object({ min_qty: z.number().positive(), unit_price: z.number().min(0) });

export const offeringConfigSchema = z.object({
  pricing: z.object({
    mode: z.enum(["fixed", "configurable", "quote"]),
    unit: z.enum(["piece", "sqm", "lm", "box"]).default("piece"),
    /** 8.25: optional formula for the base amount (agorot) — see formula.ts. */
    formula: z.string().trim().min(1).max(300).optional(),
    base_price: z.number().min(0).optional(),
    setup_fee: z.number().int().min(0).default(0),
    tiers: z.array(tier).max(30).default([]),
    quantity: z.object({
      min: z.number().int().min(1), max: z.number().int().min(1), step: z.number().int().min(1).default(1),
      presets: z.array(z.number().int().positive()).max(12).default([]),
    }),
    dimensions: z.object({ min_w: z.number().positive(), max_w: z.number().positive(), min_h: z.number().positive(), max_h: z.number().positive(),
      min_d: z.number().positive().optional(), max_d: z.number().positive().optional() }).optional(),
    min_total: z.number().int().min(0).default(0),
  }),
  options: z.array(option).max(30).default([]),
  /** Booking by date (photo shoots, events, outdoor sites): how many bookings per day, notice, horizon and working weekdays (0 = Sunday). */
  booking: z.object({
    enabled: z.boolean().default(false), capacity: z.number().int().min(1).max(50).default(1),
    min_notice_days: z.number().int().min(0).max(60).default(1), horizon_days: z.number().int().min(7).max(365).default(90),
    weekdays: z.array(z.number().int().min(0).max(6)).max(7).default([0, 1, 2, 3, 4, 5]),
  }).optional(),
  rules: z.array(z.object({
    when: z.record(z.string(), z.union([z.string(), z.boolean(), z.number()])),
    forbid: z.record(z.string(), z.array(z.union([z.string(), z.boolean(), z.number()]))),
  })).max(50).default([]),
});

export type OfferingConfig = z.infer<typeof offeringConfigSchema>;
export type Selections = { quantity?: number; width?: number; height?: number; depth?: number; date?: string; options?: Record<string, string | boolean | number> };

export type PriceLine = { key: string; amount: number };
export type PriceResult =
  | { ok: true; total: number; lines: PriceLine[]; units: number; unit_price: number; lead_days: number }
  | { ok: false; errors: string[] };

/** Half away from zero (matches Postgres numeric round). toFixed(6) absorbs binary float noise like 184.99999999. */
const round = (n: number) => Math.sign(n) * Math.round(Math.abs(Number(n.toFixed(6))));

export function computePrice(config: OfferingConfig, sel: Selections, baseLeadDays = 0): PriceResult {
  const p = config.pricing;
  const errors: string[] = [];
  if (p.mode === "quote") return { ok: false, errors: ["quote_required"] };

  const qty = Number(sel.quantity ?? p.quantity.min);
  if (!Number.isInteger(qty) || qty < p.quantity.min || qty > p.quantity.max || (qty - p.quantity.min) % p.quantity.step !== 0)
    errors.push("quantity");

  let measure = 1; // area (m²), length (m) or, for a box, unfolded surface (m²) of one piece
  const w = Number(sel.width), h = Number(sel.height), dp = Number(sel.depth);
  if (p.unit !== "piece") {
    const d = p.dimensions;
    if (!d || !(w >= d.min_w && w <= d.max_w)) errors.push("width");
    if ((p.unit === "sqm" || p.unit === "box") && (!d || !(h >= d.min_h && h <= d.max_h))) errors.push("height");
    if (p.unit === "box" && (!d || d.min_d === undefined || d.max_d === undefined || !(dp >= d.min_d && dp <= d.max_d))) errors.push("depth");
    measure = p.unit === "sqm" ? (w * h) / 10000 : p.unit === "box" ? (2 * (w * h + w * dp + h * dp)) / 10000 : w / 100;
  }

  const chosen = sel.options ?? {};
  for (const o of config.options) {
    const v = chosen[o.key];
    if (o.type === "select") {
      if (v === undefined || v === "") { if (o.required) errors.push(`option:${o.key}`); continue; }
      if (!o.choices.some((c) => c.value === v)) errors.push(`option:${o.key}`);
    } else if (o.type === "number") {
      if (v === undefined || v === "") { if (o.required) errors.push(`option:${o.key}`); continue; }
      const n = Number(v);
      if (!Number.isFinite(n) || n < o.min || n > o.max || Math.abs((n - o.min) / o.step - Math.round((n - o.min) / o.step)) > 1e-9)
        errors.push(`option:${o.key}`);
    } else if (o.type === "boolean" && v !== undefined && typeof v !== "boolean") errors.push(`option:${o.key}`);
  }
  for (const r of config.rules) {
    const matches = Object.entries(r.when).every(([k, v]) => chosen[k] === v);
    if (!matches) continue;
    for (const [k, vals] of Object.entries(r.forbid)) if (chosen[k] !== undefined && vals.includes(chosen[k] as string | boolean | number)) errors.push(`rule:${k}`);
  }
  if (errors.length) return { ok: false, errors: [...new Set(errors)] };

  const units = qty * measure;
  let base: number; let unitPrice: number;
  if (p.formula) {
    // variables: quantity, total units, one piece's measure, sizes (cm) and every number/boolean option by its key
    const vars: Record<string, number> = { qty, units, area: measure, w: p.unit === "piece" ? 0 : w, h: Number.isFinite(h) ? h : 0, d: Number.isFinite(dp) ? dp : 0 };
    for (const o of config.options) { const v = chosen[o.key]; if (o.type === "number") vars[o.key] = v === undefined || v === "" ? 0 : Number(v); else if (o.type === "boolean") vars[o.key] = v === true ? 1 : 0; }
    try { base = evalFormula(p.formula, vars); } catch { return { ok: false, errors: ["formula"] }; }
    if (base < 0) return { ok: false, errors: ["formula"] };
    unitPrice = units ? base / units : base;
  } else {
    const tiers = [...p.tiers].sort((a, b) => a.min_qty - b.min_qty);
    // highest tier reached; below the first tier, the first tier's price applies (min_total protects the vendor)
    const tierHit = tiers.filter((t) => units >= t.min_qty).pop() ?? tiers[0];
    if (!tierHit && p.base_price === undefined) return { ok: false, errors: ["no_price"] };
    unitPrice = tierHit ? tierHit.unit_price : p.base_price!;
    base = units * unitPrice;
  }

  const lines: PriceLine[] = [{ key: "base", amount: base }];
  if (p.setup_fee) lines.push({ key: "setup", amount: p.setup_fee });
  let percent = 0;
  let lead = baseLeadDays;

  const apply = (key: string, eff: z.infer<typeof priceEffect> | undefined, value = 1) => {
    if (!eff) return;
    switch (eff.mode) {
      case "per_unit": lines.push({ key, amount: eff.amount * units }); break;
      case "fixed": lines.push({ key, amount: eff.amount }); break;
      case "percent": percent += eff.amount; break;
      case "per_unit_per_value": lines.push({ key, amount: eff.amount * value * units }); break;
      case "fixed_per_value": lines.push({ key, amount: eff.amount * value }); break;
    }
  };

  for (const o of config.options) {
    const v = chosen[o.key];
    if (o.type === "select" && v !== undefined && v !== "") {
      const c = o.choices.find((x) => x.value === v)!;
      apply(`option:${o.key}`, c.price);
      lead += c.lead_days ?? 0;
    } else if (o.type === "boolean" && v === true) {
      apply(`option:${o.key}`, o.price);
      lead += o.lead_days ?? 0;
    } else if (o.type === "number" && v !== undefined && v !== "") {
      apply(`option:${o.key}`, o.price, Number(v));
    }
  }

  const subtotal = lines.reduce((s, l) => s + l.amount, 0);
  if (percent) lines.push({ key: "percent", amount: (subtotal * percent) / 100 });
  let total = round(lines.reduce((s, l) => s + l.amount, 0));
  if (total < p.min_total) { lines.push({ key: "min_total", amount: p.min_total - total }); total = p.min_total; }
  return { ok: true, total, lines, units, unit_price: unitPrice, lead_days: Math.max(1, lead) };
}

export const VAT_BPS = 1800; // 18% (Israel, 2026). Exempt dealers (osek patur) charge none.
export const withVat = (agorot: number, exempt: boolean) => (exempt ? agorot : round((agorot * (10000 + VAT_BPS)) / 10000));
export const shekel = (agorot: number, locale: string) =>
  new Intl.NumberFormat(numberLocale(locale), { style: "currency", currency: "ILS", maximumFractionDigits: agorot % 100 ? 2 : 0 }).format(agorot / 100);

/** Western digits in all three languages (standard for Arabic in Israel and consistent with inputs). */
export const numberLocale = (locale: string) => (locale === "he" ? "he-IL" : locale === "ar" ? "ar-IL-u-nu-latn" : "en-IL");
