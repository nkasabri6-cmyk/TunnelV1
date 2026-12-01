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
