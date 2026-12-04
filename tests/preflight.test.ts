import { describe, expect, it } from "vitest";
import { PDFDocument, PDFName, rgb, cmyk } from "pdf-lib";
import { imageInfo, preflight, specFor } from "../src/lib/files/preflight";

const mm = (v: number) => (v / 25.4) * 72;
const card = specFor({ categorySlug: "business-cards" });

async function pdf(opts: { w: number; h: number; trim?: [number, number, number, number]; color?: "rgb" | "cmyk"; badFont?: boolean }) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([mm(opts.w), mm(opts.h)]);
  if (opts.trim) page.setTrimBox(mm(opts.trim[0]), mm(opts.trim[1]), mm(opts.trim[2]), mm(opts.trim[3]));
  page.drawRectangle({ x: 10, y: 10, width: 20, height: 20, color: opts.color === "rgb" ? rgb(1, 0, 0) : cmyk(0, 1, 1, 0) });
  if (opts.badFont) doc.context.register(doc.context.obj({ Type: PDFName.of("FontDescriptor"), FontName: PDFName.of("Brand-Bold") }));
  return new Uint8Array(await doc.save({ useObjectStreams: false }));
}
const get = (r: Awaited<ReturnType<typeof preflight>>, k: string) => r!.checks.find((c) => c.key === k)!;

describe("preflight", () => {
  it("knows standard sizes", () => {
    expect(card).toMatchObject({ widthMm: 90, heightMm: 50, bleedMm: 3, minDpi: 300 });
    expect(specFor({ selection: { size: "a5" } })).toMatchObject({ widthMm: 148, heightMm: 210 });
    expect(specFor({ selection: { options: { size: "a4" } } })).toMatchObject({ widthMm: 210, heightMm: 297 });
    expect(specFor({}).widthMm).toBeUndefined();
  });

  it("passes a business card with 3 mm bleed, CMYK, no missing fonts", async () => {
    const r = await preflight(await pdf({ w: 96, h: 56, trim: [3, 3, 90, 50], color: "cmyk" }), "application/pdf", card);
    expect(get(r, "size").status).toBe("ok");
    expect(get(r, "bleed").status).toBe("ok");
    expect(get(r, "color").status).toBe("ok");
    expect(get(r, "fonts").status).toBe("ok");
    expect(r!.summary).toBe("ok");
  });

  it("flags a wrong size, no bleed, RGB and a font that isn't embedded", async () => {
    const r = await preflight(await pdf({ w: 210, h: 297, color: "rgb", badFont: true }), "application/pdf", card);
    expect(get(r, "size").status).toBe("fail");
    expect(get(r, "bleed").status).toBe("warn");
    expect(get(r, "color").status).toBe("warn");
    expect(get(r, "fonts")).toMatchObject({ status: "fail", values: { missing: 1 } });
    expect(r!.summary).toBe("fail");
  });

  it("measures raster images: size, bleed and resolution from pixels", async () => {
    // PNG header with width 1134 × height 661 (96×56 mm at 300 dpi)
    const png = new Uint8Array(33);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
    const dv = new DataView(png.buffer); dv.setUint32(16, 1134); dv.setUint32(20, 661);
    expect(imageInfo(png)).toMatchObject({ w: 1134, h: 661 });
    const ok = await preflight(png, "image/png", card);
    expect(get(ok, "bleed").status).toBe("ok");
    expect(get(ok, "resolution")).toMatchObject({ status: "ok" });
    dv.setUint32(16, 378); dv.setUint32(20, 220);  // same shape, 100 dpi
    const low = await preflight(png, "image/png", card);
    expect(get(low, "resolution").status).toBe("fail");
    expect(get(low, "color").status).toBe("warn");
  });
});
