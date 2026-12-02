import { describe, expect, it } from "vitest";
import { addDays, checkImport, estimate, mapHeaders, parseCsv, type PriceRule } from "../src/lib/domain/outdoor";

const site = { org_id: "o1", city: "Haifa", type_key: "billboard", price_week: 200000, price_month: 700000, min_days: 14, print_fee: 50000, install_fee: 30000 };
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

describe("outdoor pricing rules (same numbers as supabase/tests/outdoor_pro.sql)", () => {
  const s1 = { org_id: "o1", city: "Haifa", type_key: "billboard", price_week: 100000, price_month: 400000, min_days: 7, print_fee: 0, install_fee: 0 };
  const s3 = { ...s1, city: "Nazareth", type_key: "mega", price_week: 200000, price_month: 857143 };
  const d0 = "2027-03-01";
  const rule = (r: Partial<PriceRule>): PriceRule => ({ id: Math.random().toString(), org_id: "o1", name: "r", kind: "season", percent: 0, starts: null, ends: null, min_days: null, min_sites: null, city: null, type_key: null, ...r });
  const rules = [rule({ name: "Holiday", kind: "holiday", percent: 50, starts: addDays(d0, 7), ends: addDays(d0, 13) }), rule({ name: "2 weeks", kind: "duration", percent: -10, min_days: 14 }),
    rule({ name: "3+ sites", kind: "volume", percent: -5, min_sites: 3 }), rule({ name: "Nazareth only", kind: "volume", percent: -50, min_sites: 2, city: "Nazareth" }),
    rule({ org_id: "other", name: "not ours", kind: "duration", percent: -90, min_days: 2 })];
  it("applies duration, holiday overlap and volume like the database", () => {
    expect(estimate(s1, d0, addDays(d0, 13), false, false, today, rules, 1)).toMatchObject({ ok: true, space: 230000 });
    expect(estimate(s1, d0, addDays(d0, 13), false, false, today, rules, 3)).toMatchObject({ ok: true, space: 220000 });
    expect(estimate(s3, addDays(d0, 20), addDays(d0, 26), false, false, today, rules, 2)).toMatchObject({ ok: true, space: 100000 });
  });
  it("never goes below zero and lists every rule", () => {
    const e = estimate(s1, d0, addDays(d0, 13), false, false, today, [rule({ kind: "duration", percent: -90, min_days: 2 }), rule({ kind: "season", percent: -90, starts: d0, ends: addDays(d0, 30) })]);
    expect(e).toMatchObject({ ok: true, space: 0 });
    if (e.ok) expect(e.rules).toHaveLength(2);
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

import { israelToday } from "../src/lib/domain/dates";
describe("business dates", () => {
  it("uses the Israeli calendar day, not UTC", () => {
    expect(israelToday(new Date("2026-12-02T22:30:00Z"))).toBe("2026-12-03");
    expect(israelToday(new Date("2026-07-01T20:59:00Z"))).toBe("2026-07-01");
    expect(israelToday(new Date("2026-07-01T21:01:00Z"))).toBe("2026-07-02");
  });
});
