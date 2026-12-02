import { describe, expect, it } from "vitest";
import { variants } from "../src/lib/domain/search-words";

describe("search word variants", () => {
  it("drops Hebrew prefixes", () => {
    expect(variants("בדפוס")).toContain("דפוס");
    expect(variants("והפלייר")).toContain("פלייר");
    expect(variants("לוגו")).toContain("לוגו");
  });
  it("drops the Arabic article", () => {
    expect(variants("الطباعة")).toContain("طباعة");
    expect(variants("بالعربية")).toContain("عربية");
  });
  it("handles English plurals", () => {
    expect(variants("stickers")).toContain("sticker");
    expect(variants("bus")).toEqual(["bus"]);
  });
  it("keeps short words intact", () => {
    expect(variants("בד")).toEqual(["בד"]);
  });
});
