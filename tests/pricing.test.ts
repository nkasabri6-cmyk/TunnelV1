import { describe, expect, it } from "vitest";
import fixtures from "./pricing-fixtures.json";
import { computePrice, offeringConfigSchema, withVat } from "../src/lib/domain/pricing";

describe("pricing engine (TS mirror) — shared fixtures", () => {
  for (const c of fixtures.cases) {
    it(c.name, () => {
      const cfg = offeringConfigSchema.parse(fixtures.configs[c.config as keyof typeof fixtures.configs]);
      const r = computePrice(cfg, c.sel as never, c.lead);
      if ("errors" in c.expect) {
        expect(r.ok).toBe(false);
        if (!r.ok) expect([...r.errors].sort()).toEqual([...c.expect.errors!].sort());
      } else {
        expect(r.ok, JSON.stringify(r)).toBe(true);
        if (r.ok) { expect(r.total).toBe(c.expect.total); expect(r.lead_days).toBe(c.expect.lead_days); }
      }
    });
  }
  it("validates every fixture config against the schema", () => {
    for (const cfg of Object.values(fixtures.configs)) expect(offeringConfigSchema.safeParse(cfg).success).toBe(true);
  });
  it("adds VAT unless exempt", () => {
    expect(withVat(10000, false)).toBe(11800);
    expect(withVat(10000, true)).toBe(10000);
  });
});

import { PRESETS } from "../src/lib/domain/presets";
describe("catalog presets", () => {
  for (const p of PRESETS) {
    it(`${p.key} is a valid config with a computable default price`, () => {
      const cfg = offeringConfigSchema.parse(p.config);
      const opts: Record<string, string | number> = {};
      for (const o of cfg.options) {
        if (o.type === "select" && o.required) opts[o.key] = o.choices[0].value;
        if (o.type === "number" && o.required) opts[o.key] = o.min;
      }
      const r = computePrice(cfg, { quantity: cfg.pricing.quantity.min, width: cfg.pricing.dimensions?.min_w, height: cfg.pricing.dimensions?.min_h, options: opts }, p.lead);
      if (cfg.pricing.mode === "quote") expect(r.ok).toBe(false);
      else expect(r.ok, JSON.stringify(r)).toBe(true);
    });
  }
  it("catalog rule: perfect binding forbids thin booklets", () => {
    const cfg = offeringConfigSchema.parse(PRESETS.find((p) => p.key === "catalog")!.config);
    const r = computePrice(cfg, { quantity: 50, options: { pages: 16, binding: "perfect" } });
    expect(r.ok).toBe(false);
    expect(computePrice(cfg, { quantity: 50, options: { pages: 32, binding: "perfect" } }).ok).toBe(true);
  });
});
