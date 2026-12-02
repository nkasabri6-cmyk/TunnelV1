import { describe, expect, it } from "vitest";
import { addDays, checkImport, estimate, mapHeaders, parseCsv } from "../src/lib/domain/outdoor";

const site = { price_week: 200000, price_month: 700000, min_days: 14, print_fee: 50000, install_fee: 30000 };
const today = "2027-01-01";

describe("outdoor estimate (mirrors outdoor_quote)", () => {
  it("prices 41 days as one month and two weeks plus production", () => {
    const e = estimate(site, "2027-01-21", addDays("2027-01-21", 40), true, true, today);
    expect(e).toMatchObject({ ok: true, days: 41, months: 1, weeks: 2, space: 1100000, total: 1180000 });
  });
  it("enforces the minimum period and refuses the past", () => {
    expect(estimate(site, "2027-01-21", "2027-01-27", false, false, today)).toMatchObject({ ok: false, error: "min_days", min_days: 14 });
    expect(estimate(site, "2026-12-30", "2027-01-30", false, false, today)).toMatchObject({ ok: false, error: "past" });
    expect(estimate(site, "2027-02-01", "2027-01-30", false, false, today)).toMatchObject({ ok: false, error: "dates" });
  });
  it("rounds a partial week up", () => {
    expect(estimate(site, "2027-01-10", "2027-01-24", false, false, today)).toMatchObject({ ok: true, days: 15, weeks: 3, space: 600000 });
  });
});

describe("outdoor import", () => {
  it("parses CSV with quotes and maps Hebrew headers", () => {
    const g = parseCsv('﻿קוד,שם,עיר,מחיר לשבוע,מואר\r\nHF-1,"שלט ""הנמל""",חיפה,"2,500",כן\nHF-1,כפול,חיפה,100,לא\n');
    expect(g[1][1]).toBe('שלט "הנמל"');
    expect(mapHeaders(g[0])).toEqual(["code", "name", "city", "price_week", "lit"]);
    const r = checkImport(g, ["billboard"]);
    expect(r.missing).toEqual([]);
    expect(r.rows[0]).toMatchObject({ line: 2, errors: [], row: { code: "HF-1", price_week: 250000, lit: true } });
    expect(r.rows[1].errors).toContain("duplicate");
  });
  it("reports missing required columns and bad values", () => {
    const r = checkImport([["code", "name"], ["A1", "x", "zz"]], ["billboard"]);
    expect(r.missing).toEqual(["city", "price_week"]);
    const r2 = checkImport([["code", "name", "city", "price_week", "type", "lat"], ["A 1", "Board", "Haifa", "abc", "zeppelin", "40"]], ["billboard"]);
    expect(r2.rows[0].errors).toEqual(expect.arrayContaining(["code", "price_week", "type", "lat"]));
  });
});
