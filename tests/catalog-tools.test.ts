import { describe, expect, it } from "vitest";
import { checkCatalogImport, copySlug, scalePrices } from "../src/lib/domain/catalog-tools";
import { computePrice, offeringConfigSchema } from "../src/lib/domain/pricing";
import { PRESETS } from "../src/lib/domain/presets";

/** The most expensive valid order: every select at its last choice, every extra on, largest size. */
function fullSel(c: ReturnType<typeof scalePrices>) {
  const sel: Record<string, unknown> = {}; const options: Record<string, unknown> = {}; sel.options = options;
  const d = (c.pricing as { dimensions?: { max_w: number; max_h: number } }).dimensions;
  if (d) { sel.width = d.max_w; sel.height = d.max_h; }
  for (const o of c.options as { key: string; type: string; min?: number; choices?: { value: string }[] }[]) {
    if (o.type === "select" && o.choices?.length) options[o.key] = o.choices[o.choices.length - 1].value;
    if (o.type === "boolean") options[o.key] = true;
    if (o.type === "number") options[o.key] = o.min ?? 1;
  }
  return sel;
}

describe("scalePrices", () => {
  it("raises every preset by 10% and keeps it valid, with the price about 10% higher", () => {
    for (const p of PRESETS) {
      const up = scalePrices(p.config, 10);
      expect(offeringConfigSchema.safeParse(up).success, p.key).toBe(true);
      if (p.config.pricing.mode === "quote") continue;
      const before = computePrice(p.config, fullSel(p.config) as never); const after = computePrice(up, fullSel(up) as never);
      expect(before.ok && after.ok, `${p.key} ${JSON.stringify(before)}`).toBe(true);
      if (before.ok && after.ok) { expect(after.total / before.total, p.key).toBeGreaterThan(1.09); expect(after.total / before.total, p.key).toBeLessThan(1.11); }
    }
  });
  it("leaves quantities and the original untouched; refuses wild percentages", () => {
    const p = PRESETS[0];
    const copy = JSON.stringify(p.config);
    const down = scalePrices(p.config, -20);
    expect(JSON.stringify(p.config)).toBe(copy);
    expect((down.pricing as { quantity?: unknown }).quantity).toEqual((p.config.pricing as { quantity?: unknown }).quantity);
    expect(() => scalePrices(p.config, 500)).toThrow();
    expect(() => scalePrices(p.config, -95)).toThrow();
  });
});

describe("checkCatalogImport", () => {
  it("maps Hebrew headers, template names in any language, prices in shekels", () => {
    const r = checkCatalogImport([
      ["שם המוצר", "תבנית", "תיאור", "ימי ייצור", "דמי משלוח"],
      ["כרטיס VIP", "כרטיסי ביקור", "נייר עבה", "4", "₪25"],
      ["Flyer A5", "flyers", "", "", ""],
      ["", "nothing", "", "0", "-3"],
    ]);
    expect(r.missing).toEqual([]);
    expect(r.rows[0]).toMatchObject({ line: 2, errors: [], row: { title: "כרטיס VIP", template: "business_cards", summary: "נייר עבה", lead_days: 4, shipping_fee: 2500 } });
    expect(r.rows[1].row.template).toBe("flyers");
    expect(r.rows[2].errors).toEqual(["title", "template", "lead_days", "shipping_fee"]);
  });
  it("reports missing required columns", () => {
    expect(checkCatalogImport([["name"], ["x"]]).missing).toEqual(["template"]);
  });
});

describe("copySlug", () => {
  it("adds -copy, numbers further copies, keeps the length limit", () => {
    expect(copySlug("cards", 1)).toBe("cards-copy");
    expect(copySlug("cards-copy", 2)).toBe("cards-copy-2");
    expect(copySlug("a".repeat(80), 3).length).toBeLessThanOrEqual(80);
    expect(copySlug("a".repeat(80), 3)).toMatch(/^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$/);
  });
});
