import { describe, expect, it } from "vitest";
import { WORKSPACE_MODULES, canOpen, jobKindsFor } from "../src/lib/domain/modules";

const all = () => true;
const open = (types: string[]) => WORKSPACE_MODULES.filter((m) => canOpen(m, all, types)).map((m) => m.key);

describe("a business with several types gets the modules of every type (13.11)", () => {
  it("print house + influencer: operations and media kit together", () => {
    expect(open(["print_house"])).toContain("operations");
    expect(open(["print_house"])).not.toContain("mediaKit");
    expect(open(["influencer"])).toContain("mediaKit");
    const both = open(["print_house", "influencer"]);
    expect(both).toContain("operations");
    expect(both).toContain("mediaKit");
  });
  it("field work types are merged without duplicates, plus 'other'", () => {
    const k = jobKindsFor(["print_house", "signage"]);
    expect(k).toEqual(expect.arrayContaining(["production_run", "delivery", "meeting", "measurement", "installation", "other"]));
    expect(new Set(k).size).toBe(k.length);
  });
  it("a customer business without vendor types doesn't get operations", () => {
    expect(open(["customer"])).not.toContain("operations");
  });
});
