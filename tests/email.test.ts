import { describe, expect, it } from "vitest";
import { escapeHtml, fill, renderEmail, safeUrl, samplePayload, money } from "../src/lib/email/render";
import { signSvix, verifySvix } from "../src/lib/email/webhook";
import { checkUnsubscribe, unsubscribeToken } from "../src/lib/email/links";
import { TEMPLATE_META } from "../src/lib/email/catalog";
import { DEFAULT_CONTENT } from "../src/lib/email/defaults";
import { blockReason } from "../src/lib/email/gate";

const brand = { siteUrl: "https://tunnel.co.il", supportEmail: "support@tunnel.co.il" };

describe("email renderer", () => {
  it("escapes every variable and keeps RTL for Hebrew and Arabic", () => {
    const r = renderEmail({ locale: "he", content: { subject: "שלום {{name}}", heading: "<b>{{name}}</b>", body: "x {{name}}", cta_label: "לחצו", cta_path: "/orders" },
      payload: { name: "<script>alert(1)</script>" }, brand, category: "orders" });
    expect(r.html).not.toContain("<script>");
    expect(r.html).toContain("&lt;script&gt;");
    expect(r.html).toContain('dir="rtl"');
    expect(r.html).toContain("https://tunnel.co.il/orders");
    expect(renderEmail({ locale: "en", content: DEFAULT_CONTENT["order.received"].en, payload: {}, brand }).html).toContain('dir="ltr"');
  });
  it("reports missing variables and never prints raw braces", () => {
    const r = renderEmail({ locale: "en", content: { subject: "Order {{order_number}}", heading: "h", body: "for {{vendor_name}}" }, payload: {}, brand });
    expect(r.missing.sort()).toEqual(["order_number", "vendor_name"]);
    expect(r.html).not.toMatch(/\{\{/);
  });
  it("money is in agorot and order emails say they are not a tax invoice", () => {
    expect(money(123450, "en")).toContain("1,234.50");
    const r = renderEmail({ locale: "en", content: DEFAULT_CONTENT["order.received"].en, payload: samplePayload("en"), brand, category: "orders" });
    expect(r.html).toContain("not a tax invoice");
    expect(r.text).toContain("Business cards ×500");
    expect(r.html).toContain("₪");
  });
  it("buttons only link to TUNNEL", () => {
    expect(safeUrl("https://evil.example/x", brand.siteUrl)).toBeNull();
    expect(safeUrl("//evil.example", brand.siteUrl)).toBeNull();
    expect(safeUrl("javascript:alert(1)", brand.siteUrl)).toBeNull();
    expect(safeUrl("/orders/1", brand.siteUrl)).toBe("https://tunnel.co.il/orders/1");
    expect(safeUrl("https://auth.supabase.co/verify", brand.siteUrl, ["auth.supabase.co"])).toBe("https://auth.supabase.co/verify");
  });
  it("marketing has an unsubscribe link, operational mail links to preferences", () => {
    const m = renderEmail({ locale: "ar", content: DEFAULT_CONTENT["mkt.new_deals"].ar, payload: samplePayload("ar"), brand, marketing: true, unsubscribeUrl: "https://tunnel.co.il/unsubscribe?u=1&t=2" });
    expect(m.html).toContain("unsubscribe?u=1&amp;t=2");
    const o = renderEmail({ locale: "he", content: DEFAULT_CONTENT["order.shipped"].he, payload: samplePayload("he"), brand });
    expect(o.html).toContain("/account/notifications");
  });
  it("fill and escape helpers", () => {
    const miss = new Set<string>();
    expect(fill("a {{x}} {{y}}", { x: "1" }, miss)).toBe("a 1 ");
    expect([...miss]).toEqual(["y"]);
    expect(escapeHtml(`"'&`)).toBe("&quot;&#39;&amp;");
  });
});

describe("template catalog", () => {
  it("has 107 templates, each in he/ar/en, and sample data fills every variable", () => {
    expect(TEMPLATE_META.length).toBe(107);
    for (const m of TEMPLATE_META) {
      for (const l of ["he", "ar", "en"] as const) {
        const c = DEFAULT_CONTENT[m.key][l];
        expect(c.subject.length, m.key).toBeGreaterThan(1);
        const r = renderEmail({ locale: l, content: c, payload: samplePayload(l), brand, category: m.category, marketing: m.marketing });
        expect(r.missing, `${m.key}/${l}`).toEqual([]);
      }
      expect(m.essential && m.marketing).toBe(false);
    }
  });
  it("marketing templates are all in the marketing category and security mail is essential", () => {
    expect(TEMPLATE_META.filter((m) => m.marketing).every((m) => m.category === "marketing")).toBe(true);
    expect(TEMPLATE_META.filter((m) => m.topic === "security").every((m) => m.essential)).toBe(true);
  });
});

describe("webhook signature (Svix)", () => {
  const secret = "whsec_" + btoa("0123456789abcdef0123456789abcdef");
  it("accepts a valid signature and refuses tampering, old timestamps and missing headers", async () => {
    const now = Date.now(); const ts = String(Math.floor(now / 1000)); const body = '{"type":"email.delivered"}';
    const sig = await signSvix(secret, "msg_1", ts, body);
    expect(await verifySvix(secret, { id: "msg_1", timestamp: ts, signature: `v1,${sig}` }, body, now)).toBe(true);
    expect(await verifySvix(secret, { id: "msg_1", timestamp: ts, signature: `v1,${sig}` }, body + " ", now)).toBe(false);
    expect(await verifySvix(secret, { id: "msg_1", timestamp: String(Number(ts) - 600), signature: `v1,${sig}` }, body, now)).toBe(false);
    expect(await verifySvix(secret, { id: null, timestamp: ts, signature: `v1,${sig}` }, body, now)).toBe(false);
    expect(await verifySvix("", { id: "msg_1", timestamp: ts, signature: `v1,${sig}` }, body, now)).toBe(false);
  });
});

describe("unsubscribe links and the sending gate", () => {
  it("signs per user and refuses other users or short secrets", async () => {
    const s = "x".repeat(32);
    const tok = (await unsubscribeToken("u1", s))!;
    expect(await checkUnsubscribe("u1", tok, s)).toBe(true);
    expect(await checkUnsubscribe("u2", tok, s)).toBe(false);
    expect(await unsubscribeToken("u1", "short")).toBeNull();
  });
  it("never sends from the demo or before a successful connection test", () => {
    expect(blockReason({ status: "connected", sending_enabled: true }, true, true, true)).toBe("demo");
    expect(blockReason({ status: "connected", sending_enabled: true }, false, false, true)).toBe("not_configured");
    expect(blockReason({ status: "failed", sending_enabled: false }, false, true, true)).toBe("not_connected");
    expect(blockReason({ status: "connected", sending_enabled: false }, false, true, true)).toBe("sending_disabled");
    expect(blockReason({ status: "connected", sending_enabled: true }, false, true, false)).toBe("no_service_key");
    expect(blockReason({ status: "connected", sending_enabled: true }, false, true, true)).toBeNull();
  });
});
