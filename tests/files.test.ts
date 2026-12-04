import { describe, expect, it } from "vitest";
import { contentMatches, resolveMime, safeFileName, storageKey } from "../src/lib/files/rules";

const bytes = (...xs: (number | string)[]) =>
  new Uint8Array(xs.flatMap((x) => (typeof x === "string" ? [...x].map((c) => c.charCodeAt(0)) : [x])));
// same rule as the CHECK constraint on file_assets.path
const DB_PATH = (org: string) => new RegExp(`^${org}/[0-9a-f-]{36}-[^/]{1,200}$`);

describe("file rules", () => {
  const org = "8f6c2b1e-1111-4a2b-9c3d-123456789abc";
  const id = "0b9a4c1d-2222-4e5f-8a6b-abcdefabcdef";

  it("builds storage keys the database accepts, even for Hebrew/Arabic names", () => {
    for (const n of ["כרטיסי ביקור סופי.pdf", "بطاقة.ai", "../../etc/passwd", "logo FINAL v2.PSD", "noext"]) {
      const k = storageKey(org, id, n);
      expect(k).toMatch(DB_PATH(org));
      expect(k.split("/")).toHaveLength(2);
    }
    expect(storageKey(org, id, "Logo FINAL.PSD")).toBe(`${org}/${id}-Logo-FINAL.psd`);
  });

  it("infers design-file types from the extension when the browser doesn't know them", () => {
    expect(resolveMime("cover.ai", "")).toBe("application/postscript");
    expect(resolveMime("mock.psd", "application/octet-stream")).toBe("image/vnd.adobe.photoshop");
    expect(resolveMime("x.exe", "application/x-msdownload")).toBeNull();
    expect(resolveMime("run.html", "text/html")).toBeNull();
  });

  it("accepts real content and rejects mismatches", () => {
    expect(contentMatches("application/pdf", bytes("%PDF-1.7\n"))).toBe(true);
    expect(contentMatches("application/pdf", bytes(0x89, "PNG", 0x0d, 0x0a, 0x1a, 0x0a))).toBe(false);
    expect(contentMatches("image/png", bytes(0x89, "PNG", 0x0d, 0x0a, 0x1a, 0x0a, 0, 0))).toBe(true);
    expect(contentMatches("image/jpeg", bytes(0xff, 0xd8, 0xff, 0xe0))).toBe(true);
    expect(contentMatches("image/webp", bytes("RIFF", 0, 0, 0, 0, "WEBPVP8 "))).toBe(true);
    expect(contentMatches("application/postscript", bytes("%!PS-Adobe-3.0 EPSF"))).toBe(true);
    expect(contentMatches("application/postscript", bytes("%PDF-1.5"))).toBe(true); // PDF-compatible .ai
    expect(contentMatches("image/vnd.adobe.photoshop", bytes("8BPS", 0, 1))).toBe(true);
    expect(contentMatches("application/vnd.openxmlformats-officedocument.wordprocessingml.document", bytes("PK", 3, 4))).toBe(true);
    expect(contentMatches("video/mp4", bytes(0, 0, 0, 0x18, "ftypmp42"))).toBe(true);
    expect(contentMatches("text/csv", bytes("a,b\n1,2\n"))).toBe(true);
    expect(contentMatches("text/plain", bytes("abc", 0, "def"))).toBe(false);
    expect(contentMatches("application/pdf", new Uint8Array())).toBe(false);
  });

  it("refuses SVG with scripts or event handlers", () => {
    const enc = (s: string) => new TextEncoder().encode(s);
    expect(contentMatches("image/svg+xml", enc('<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>'))).toBe(true);
    expect(contentMatches("image/svg+xml", enc("<svg><script>alert(1)</script></svg>"))).toBe(false);
    expect(contentMatches("image/svg+xml", enc('<svg onload="alert(1)"></svg>'))).toBe(false);
    expect(contentMatches("image/svg+xml", enc('<svg><a href="javascript:alert(1)">x</a></svg>'))).toBe(false);
  });

  it("keeps display names readable but safe", () => {
    expect(safeFileName("כרטיס ביקור / סופי?.pdf")).toBe("כרטיס_ביקור_סופי.pdf");
    expect(safeFileName("...hidden")).toBe("hidden");
  });
});

describe("brand fonts", () => {
  it("accepts real font files and refuses renamed ones", () => {
    expect(resolveMime("Brand.woff2", "")).toBe("font/woff2");
    expect(resolveMime("Brand-Bold.otf", "application/octet-stream")).toBe("font/otf");
    expect(contentMatches("font/woff2", new TextEncoder().encode("wOF2\x00\x01"))).toBe(true);
    expect(contentMatches("font/otf", new TextEncoder().encode("OTTO\x00"))).toBe(true);
    expect(contentMatches("font/ttf", new Uint8Array([0, 1, 0, 0, 0, 9]))).toBe(true);
    expect(contentMatches("font/woff", new TextEncoder().encode("%PDF-1.4"))).toBe(false);
  });
});
