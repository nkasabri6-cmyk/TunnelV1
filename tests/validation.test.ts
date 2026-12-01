import { describe, expect, it } from "vitest";
import { dbErrorKey, isValidIsraeliId, slugify, vendorApplicationSchema, workspaceSchema } from "../src/lib/domain/validation";

describe("isValidIsraeliId", () => {
  it("accepts valid numbers", () => {
    expect(isValidIsraeliId("123456782")).toBe(true);
    expect(isValidIsraeliId("000000018")).toBe(true);
  });
  it("rejects bad check digits and junk", () => {
    expect(isValidIsraeliId("123456789")).toBe(false);
    expect(isValidIsraeliId("abc")).toBe(false);
    expect(isValidIsraeliId("1234")).toBe(false);
    expect(isValidIsraeliId("1234567890")).toBe(false);
  });
});

describe("slugify", () => {
  it("makes url handles", () => {
    expect(slugify("Studio Nader 2026!")).toBe("studio-nader-2026");
    expect(slugify("  --A__b  ")).toBe("a-b");
  });
  it("returns empty for Hebrew/Arabic-only names", () => {
    expect(slugify("סטודיו")).toBe("");
    expect(slugify("استوديو")).toBe("");
  });
});

describe("workspaceSchema", () => {
  it("validates", () => {
    expect(workspaceSchema.safeParse({ name: "Studio", slug: "studio-a", businessTypes: ["print_house"] }).success).toBe(true);
    expect(workspaceSchema.safeParse({ name: "S", slug: "studio-a", businessTypes: ["print_house"] }).success).toBe(false);
    expect(workspaceSchema.safeParse({ name: "Studio", slug: "-bad", businessTypes: ["print_house"] }).success).toBe(false);
    expect(workspaceSchema.safeParse({ name: "Studio", slug: "ok-slug", businessTypes: [] }).success).toBe(false);
  });
});

describe("vendorApplicationSchema", () => {
  const base = {
    legal_entity: "licensed_dealer", legal_name: "Studio A", tax_id: "123456782", owner_name: "Nader",
    contact_email: "a@b.co", contact_phone: "050-1234567", business_types: ["print_house"],
    category_ids: ["7c9e6679-7425-40de-944b-e07fc1f90ae7"], service_areas: [], portfolio_urls: [],
    website: "", about: "", accept_terms: true,
  };
  it("accepts a complete application", () => expect(vendorApplicationSchema.safeParse(base).success).toBe(true));
  it("rejects invalid tax id", () => expect(vendorApplicationSchema.safeParse({ ...base, tax_id: "123456789" }).success).toBe(false));
  it("requires terms", () => expect(vendorApplicationSchema.safeParse({ ...base, accept_terms: false }).success).toBe(false));
});

describe("dbErrorKey", () => {
  it("maps database errors", () => {
    expect(dbErrorKey('duplicate key value violates unique constraint "organizations_slug_key"')).toBe("slugTaken");
    expect(dbErrorKey("workspace needs at least one owner")).toBe("lastOwner");
    expect(dbErrorKey("forbidden")).toBe("forbidden");
    expect(dbErrorKey("weird")).toBe("generic");
  });
});

import { nextStatuses } from "../src/lib/domain/order-flow";
describe("order flow (UI mirror of transition_order)", () => {
  it("vendor and buyer moves", () => {
    expect(nextStatuses("pending_vendor", "vendor")).toEqual(["accepted", "declined"]);
    expect(nextStatuses("pending_vendor", "buyer")).toEqual(["cancelled"]);
    expect(nextStatuses("delivered", "vendor")).toEqual([]);
    expect(nextStatuses("completed", "buyer")).toEqual([]);
  });
});
