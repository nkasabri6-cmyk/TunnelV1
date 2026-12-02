import { describe, expect, it } from "vitest";
import { docTotals, minutesFmt } from "../src/lib/domain/documents";

// Same cases as supabase/tests/business_os.sql (the DB trigger is authoritative; this mirrors it for the live editor preview).
describe("document totals mirror", () => {
  it("applies discount before 18% VAT", () => {
    expect(docTotals([{ description: "logo", qty: 1, unit_price: 800000 }, { description: "brand", qty: 2, unit_price: 200000 }], 100000, false))
      .toEqual({ subtotal: 1100000, vat: 198000, total: 1298000 });
  });
  it("single line", () => expect(docTotals([{ description: "x", qty: 1, unit_price: 100 }], 0, false)).toEqual({ subtotal: 100, vat: 18, total: 118 }));
  it("vat exempt", () => expect(docTotals([{ description: "x", qty: 3, unit_price: 333 }], 0, true)).toEqual({ subtotal: 999, vat: 0, total: 999 }));
  it("discount never makes it negative", () => expect(docTotals([{ description: "x", qty: 1, unit_price: 100 }], 500, false).total).toBe(0));
  it("rounds half away from zero", () => expect(docTotals([{ description: "x", qty: 0.5, unit_price: 5 }], 0, true).subtotal).toBe(3));
  it("formats minutes", () => expect(minutesFmt(125)).toBe("2:05"));
});
