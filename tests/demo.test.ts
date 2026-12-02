import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEMO_ACCOUNTS, DEMO_GROUPS, landingHref } from "../src/lib/demo/accounts";
import { IS_DEMO, demoPass, hasDemoPass, isDemoKey } from "../src/lib/demo/config";
import { lockedPage } from "../src/lib/demo/locked-page";
import { BUSINESS_TYPES } from "../src/lib/domain/validation";
import { PLANNED_MODULES } from "../src/lib/domain/modules";

const seed = readFileSync("supabase/demo/02_seed.sql", "utf8") + readFileSync("supabase/demo/03_outdoor.sql", "utf8");
const users = readFileSync("supabase/demo/01_users.sql", "utf8");
const migrations = readdirSync("supabase/migrations").map((f) => readFileSync(`supabase/migrations/${f}`, "utf8")).join("\n");

describe("demo/production separation", () => {
  it("is off unless the deployment says TUNNEL_ENV=demo", async () => {
    expect(IS_DEMO).toBe(false);
    expect(await demoPass()).toBeNull();
    expect(await isDemoKey("anything-anything-anything")).toBe(false);
    expect(await hasDemoPass("x")).toBe(false);
  });

  it("never ships demo SQL in production migrations", () => {
    expect(migrations).not.toMatch(/\bdemo\.|demo_reset|demo\.tunnel\.test/);
    expect(seed).toMatch(/DEMO DATABASE ONLY/);
    expect(users).toMatch(/DEMO DATABASE ONLY/);
  });

  it("keeps public sign-up closed and turns on order requests only inside the demo seed", () => {
    expect(seed).toMatch(/set enabled = false where key = 'auth\.signup_open'/);
    expect(users).toMatch(/set enabled = false where key = 'auth\.signup_open';\s*end \$\$/);
    expect(migrations).not.toMatch(/set enabled = true where key = 'marketplace\.orders'/);
  });

  it("locked page shows no app data and asks for the key over POST", () => {
    const html = lockedPage(true);
    expect(html).toContain('method="post" action="/api/demo/enter"');
    expect(html).toContain("noindex");
    expect(html).toContain('role="alert"');
    expect(lockedPage(false)).not.toContain('role="alert"');
  });
});

describe("demo accounts", () => {
  it("are unique, grouped and all use the reserved test domain", () => {
    expect(new Set(DEMO_ACCOUNTS.map((a) => a.key)).size).toBe(DEMO_ACCOUNTS.length);
    expect(new Set(DEMO_ACCOUNTS.map((a) => a.email)).size).toBe(DEMO_ACCOUNTS.length);
    for (const a of DEMO_ACCOUNTS) {
      expect(a.email).toMatch(/^[a-z-]+@demo\.tunnel\.test$/);
      expect(DEMO_GROUPS.some((g) => g.key === a.group)).toBe(true);
      for (const l of ["he", "ar", "en"] as const) { expect(a.name[l].length).toBeGreaterThan(1); expect(a.desc[l].length).toBeGreaterThan(5); }
      expect(users).toContain(a.email);
    }
  });

  it("cover every account type the brief lists", () => {
    const keys = DEMO_ACCOUNTS.map((a) => a.key);
    for (const k of ["super_admin", "platform_support", "platform_finance", "customer", "business_customer", "print_owner", "agency_owner",
      "designer_owner", "signage_owner", "outdoor_owner", "photographer", "video_owner", "social_manager", "influencer", "content_creator",
      "print_pm", "print_sales", "print_designer", "print_production", "print_finance", "print_support", "signage_installer", "agency_employee"]) {
      expect(keys).toContain(k);
    }
  });

  it("land on a workspace the seed actually creates", () => {
    for (const a of DEMO_ACCOUNTS) {
      const href = landingHref(a);
      if (href.startsWith("/app/")) expect(seed).toContain(`'${a.landing}'`);
      else expect(["/", "/admin"]).toContain(href);
    }
  });

  it("are referenced by the seed with keys that exist", () => {
    const used = new Set([...seed.matchAll(/demo\.(?:act|uid|move|buy)\('([a-z_]+)'/g)].map((m) => m[1]));
    for (const k of used) expect(DEMO_ACCOUNTS.some((a) => a.key === k), k).toBe(true);
  });
});

describe("business types", () => {
  it("every type has planned modules (the new outdoor and creator types included)", () => {
    for (const b of BUSINESS_TYPES) expect(PLANNED_MODULES[b]?.length, b).toBeGreaterThan(0);
    expect(migrations).toMatch(/add value if not exists 'outdoor_media'/);
    expect(migrations).toMatch(/add value if not exists 'content_creator'/);
  });
});

describe("readiness", () => {
  it("matches the binding tracker", () => {
    expect(() => execFileSync("python3", ["scripts/demo/readiness.py", "--check"], { stdio: "pipe" })).not.toThrow();
  });
});
