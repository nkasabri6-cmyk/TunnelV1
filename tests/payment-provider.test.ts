import { describe, expect, it } from "vitest";
import { getProvider, PROVIDER_ENV, PROVIDERS, providerStatus } from "../src/lib/payments/provider";

describe("payment provider status", () => {
  it("is never connected just because credentials exist", () => {
    const env = Object.fromEntries(PROVIDER_ENV.grow.map((k) => [k, "x"]));
    expect(providerStatus("grow", {}, null)).toBe("not_configured");
    expect(providerStatus("grow", { GROW_API_KEY: "x" }, { ok: true })).toBe("not_configured");
    expect(providerStatus("grow", env, null)).toBe("configured_untested");
    expect(providerStatus("grow", env, { ok: false })).toBe("failed");
    expect(providerStatus("grow", env, { ok: true })).toBe("connected");
  });
  it("ships no live provider", () => {
    for (const p of PROVIDERS) expect(getProvider(p)).toBeNull();
  });
});
