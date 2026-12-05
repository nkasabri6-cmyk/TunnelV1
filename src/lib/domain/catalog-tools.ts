import type { OfferingConfig } from "./pricing";
import { PRESETS } from "./presets";

/** Raise or lower every money amount in an offering's pricing by a percentage (−90…+300). Quantities stay as they are. */
export function scalePrices(config: OfferingConfig, pct: number): OfferingConfig {
  if (!Number.isFinite(pct) || pct < -90 || pct > 300) throw new Error("pct out of range");
  const f = 1 + pct / 100;
  // negative amounts (a cheaper choice, e.g. a smaller size) scale too
  const money = (n: unknown) => (typeof n === "number" ? Math.round(n * f * 100) / 100 : n);
  const c = structuredClone(config) as unknown as Record<string, unknown>;
  const p = c.pricing as Record<string, unknown> | undefined;
  if (p) {
    for (const k of ["base_price", "setup_fee", "min_total"]) if (k in p) p[k] = typeof p[k] === "number" ? Math.round(Number(money(p[k]))) : p[k];
    if (Array.isArray(p.tiers)) p.tiers = (p.tiers as Record<string, unknown>[]).map((t) => ({ ...t, unit_price: money(t.unit_price) }));
  }
  const price = (o: Record<string, unknown>) => {
    const pr = o.price as Record<string, unknown> | undefined;
    // a percentage surcharge (e.g. rush +50%) already follows the base price
    if (pr && typeof pr.amount === "number" && pr.mode !== "percent") o.price = { ...pr, amount: pr.mode === "fixed" ? Math.round(Number(money(pr.amount))) : money(pr.amount) };
  };
  for (const o of (c.options as Record<string, unknown>[] | undefined) ?? []) {
    price(o);
    for (const ch of (o.choices as Record<string, unknown>[] | undefined) ?? []) price(ch);
  }
  return c as unknown as OfferingConfig;
}

export const IMPORT_COLS = ["title", "template", "summary", "lead_days", "shipping_fee"] as const;
export type CatalogImportKey = (typeof IMPORT_COLS)[number];
export type CatalogImportRow = { title: string; template: string; summary?: string; lead_days?: number; shipping_fee?: number };
export type CatalogChecked = { line: number; row: CatalogImportRow; errors: string[] };

const ALIASES: Record<string, CatalogImportKey> = {
  title: "title", name: "title", "שם": "title", "שם המוצר": "title", "الاسم": "title", "اسم المنتج": "title",
  template: "template", type: "template", "תבנית": "template", "סוג": "template", "قالب": "template", "النوع": "template",
  summary: "summary", description: "summary", "תיאור": "summary", "תיאור קצר": "summary", "وصف": "summary",
  lead_days: "lead_days", lead: "lead_days", "ימי ייצור": "lead_days", "זמן ייצור": "lead_days", "أيام الإنتاج": "lead_days",
  shipping_fee: "shipping_fee", shipping: "shipping_fee", "משלוח": "shipping_fee", "דמי משלוח": "shipping_fee", "الشحن": "shipping_fee",
};

/** Reads a sheet (first row = headers, any of he/ar/en names) into rows ready to create drafts; lists problems per row. */
export function checkCatalogImport(grid: (string | number | boolean | null)[][]): { columns: (CatalogImportKey | null)[]; rows: CatalogChecked[]; missing: CatalogImportKey[] } {
  const [head = [], ...body] = grid;
  const columns = head.map((h) => ALIASES[String(h ?? "").trim().toLowerCase()] ?? null);
  const missing = (["title", "template"] as const).filter((k) => !columns.includes(k));
  const templates = new Map<string, string>();
  for (const p of PRESETS) { templates.set(p.key, p.key); for (const l of ["he", "ar", "en"] as const) templates.set(p.title[l].trim().toLowerCase(), p.key); }
  const rows = body.slice(0, 500).map((cells, i) => {
    const raw: Record<string, string> = {}; const errors: string[] = [];
    columns.forEach((k, j) => { if (k) raw[k] = String(cells[j] ?? "").trim(); });
    const row: CatalogImportRow = { title: raw.title ?? "", template: templates.get((raw.template ?? "").toLowerCase()) ?? "" };
    if (!row.title || row.title.length > 120) errors.push("title");
    if (!row.template) errors.push("template");
    if (raw.summary) { if (raw.summary.length > 300) errors.push("summary"); else row.summary = raw.summary; }
    if (raw.lead_days) { const n = Number(raw.lead_days); if (!Number.isInteger(n) || n < 1 || n > 365) errors.push("lead_days"); else row.lead_days = n; }
    if (raw.shipping_fee) { const n = Number(raw.shipping_fee.replace(/[₪,\s]/g, "")); if (!Number.isFinite(n) || n < 0 || n > 100000) errors.push("shipping_fee"); else row.shipping_fee = Math.round(n * 100); }
    return { line: i + 2, row, errors };
  });
  return { columns, rows, missing };
}

/** A slug for a copy: "<slug>-copy", then "-copy-2"… within the 80-char limit. */
export function copySlug(slug: string, n: number) {
  const tail = n <= 1 ? "-copy" : `-copy-${n}`;
  return slug.replace(/-copy(-\d+)?$/, "").slice(0, 80 - tail.length).replace(/-+$/, "") + tail;
}
