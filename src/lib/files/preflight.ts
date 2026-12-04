/**
 * Automatic print-file check (preflight). Reads a PDF or a raster image and compares it with what the product needs:
 * trim size, bleed, resolution, embedded fonts and color mode. The result is advice for both sides — the business
 * still checks the file and the customer still approves a proof before production.
 */
import { PDFDocument, PDFDict, PDFName, PDFRawStream, PDFNumber, PDFArray, decodePDFRawStream } from "pdf-lib";

export type CheckStatus = "ok" | "warn" | "fail" | "info";
export type Check = { key: "format" | "size" | "bleed" | "resolution" | "fonts" | "color" | "pages"; status: CheckStatus; values?: Record<string, string | number> };
export type Preflight = { kind: "pdf" | "image"; checks: Check[]; summary: CheckStatus };
export type Spec = { widthMm?: number; heightMm?: number; bleedMm: number; minDpi: number };

const MM_PER_PT = 25.4 / 72;
const round1 = (n: number) => Math.round(n * 10) / 10;

/** Common Israeli print sizes by option value or category. */
export const STANDARD_SIZES: Record<string, [number, number]> = {
  a3: [297, 420], a4: [210, 297], a5: [148, 210], a6: [105, 148], dl: [99, 210], "business-cards": [90, 50], card: [90, 50],
};

export function specFor(opts: { selection?: Record<string, unknown> | null; categorySlug?: string | null; printSpec?: Partial<Spec> | null }): Spec {
  const base: Spec = { bleedMm: 3, minDpi: 300 };
  if (opts.printSpec?.widthMm && opts.printSpec?.heightMm) return { ...base, ...opts.printSpec } as Spec;
  const sel = opts.selection as { size?: unknown; options?: { size?: unknown } } | null;
  const size = String(sel?.options?.size ?? sel?.size ?? "").toLowerCase();
  const std = STANDARD_SIZES[size] ?? (opts.categorySlug ? STANDARD_SIZES[opts.categorySlug] : undefined);
  return std ? { ...base, widthMm: std[0], heightMm: std[1] } : base;
}

const fits = (w: number, h: number, W: number, H: number, tol = 1.2) =>
  (Math.abs(w - W) <= tol && Math.abs(h - H) <= tol) || (Math.abs(w - H) <= tol && Math.abs(h - W) <= tol);

function summarize(checks: Check[]): CheckStatus {
  return checks.some((c) => c.status === "fail") ? "fail" : checks.some((c) => c.status === "warn") ? "warn" : "ok";
}

// ---------------------------------------------------------------- PDF
export async function preflightPdf(bytes: Uint8Array, spec: Spec): Promise<Preflight> {
  const checks: Check[] = [{ key: "format", status: "ok", values: { format: "PDF" } }];
  let doc: PDFDocument;
  try { doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false }); }
  catch { return { kind: "pdf", checks: [{ key: "format", status: "fail", values: { format: "PDF" } }], summary: "fail" }; }
  const pages = doc.getPages();
  checks.push({ key: "pages", status: "info", values: { pages: pages.length } });
  const p = pages[0];
  const media = p.getMediaBox(); const trim = p.getTrimBox(); const bleed = p.getBleedBox();
  const tw = round1(trim.width * MM_PER_PT), th = round1(trim.height * MM_PER_PT);
  const mw = round1(media.width * MM_PER_PT), mh = round1(media.height * MM_PER_PT);
  if (spec.widthMm && spec.heightMm) {
    const W = spec.widthMm, H = spec.heightMm, b = spec.bleedMm;
    const trimOk = fits(tw, th, W, H);
    const mediaWithBleed = fits(mw, mh, W + 2 * b, H + 2 * b, 1.5);
    checks.push({ key: "size", status: trimOk || mediaWithBleed || fits(mw, mh, W, H) ? "ok" : "fail", values: { found: `${tw}×${th}`, expected: `${W}×${H}` } });
  } else {
    checks.push({ key: "size", status: "info", values: { found: `${tw}×${th}` } });
  }
  // bleed: a bleed box (or a page) larger than the trim box by at least ~2.5 mm on every side
  const bw = round1(bleed.width * MM_PER_PT), bh = round1(bleed.height * MM_PER_PT);
  const extra = Math.min(bw - tw, bh - th, mw - tw, mh - th) / 2;
  const hasTrimBox = Math.abs(trim.width - media.width) > 0.5 || Math.abs(trim.height - media.height) > 0.5;
  const sizedWithBleed = spec.widthMm && spec.heightMm ? fits(mw, mh, spec.widthMm + 2 * spec.bleedMm, spec.heightMm + 2 * spec.bleedMm, 1.5) : false;
  const bleedMm = hasTrimBox ? round1(extra) : sizedWithBleed ? spec.bleedMm : 0;
  checks.push({ key: "bleed", status: bleedMm >= spec.bleedMm - 0.6 ? "ok" : "warn", values: { found: bleedMm, expected: spec.bleedMm } });

  // fonts, colors and images: walk every object once
  let fonts = 0, notEmbedded = 0, rgb = false, cmyk = false, images = 0, minImgDpi = Infinity;
  const pageWIn = (mw / 25.4) || 1;
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    const dict = obj instanceof PDFDict ? obj : obj instanceof PDFRawStream ? obj.dict : null;
    if (!dict) continue;
    const type = dict.get(PDFName.of("Type")); const subtype = dict.get(PDFName.of("Subtype"));
    if (type === PDFName.of("FontDescriptor")) {
      fonts++;
      if (!dict.get(PDFName.of("FontFile")) && !dict.get(PDFName.of("FontFile2")) && !dict.get(PDFName.of("FontFile3"))) notEmbedded++;
    }
    if (subtype === PDFName.of("Image")) {
      images++;
      const w = dict.get(PDFName.of("Width"));
      if (w instanceof PDFNumber) minImgDpi = Math.min(minImgDpi, w.asNumber() / pageWIn);
      const cs = dict.get(PDFName.of("ColorSpace"));
      if (cs === PDFName.of("DeviceRGB")) rgb = true;
      if (cs === PDFName.of("DeviceCMYK")) cmyk = true;
      if (cs instanceof PDFArray && cs.get(0) === PDFName.of("ICCBased")) rgb = true;
    }
  }
  // color operators in page content: "rg"/"RG" = RGB, "k"/"K" = CMYK
  for (const pg of pages.slice(0, 4)) {
    const contents = pg.node.Contents();
    const streams = contents instanceof PDFArray ? contents.asArray() : contents ? [contents] : [];
    for (const ref of streams) {
      const s = doc.context.lookup(ref);
      if (s instanceof PDFRawStream) {
        let raw: Uint8Array;
        try { raw = s.dict.get(PDFName.of("Filter")) ? decodePDFRawStream(s).decode() : s.contents; } catch { continue; }
        const txt = new TextDecoder("latin1").decode(raw.slice(0, 200000));
        if (/\s(rg|RG)\s/.test(txt)) rgb = true;
        if (/\s(k|K)\s/.test(txt)) cmyk = true;
      }
    }
  }
  checks.push({ key: "fonts", status: notEmbedded > 0 ? "fail" : "ok", values: { fonts, missing: notEmbedded } });
  checks.push({ key: "color", status: rgb ? "warn" : "ok", values: { mode: rgb && cmyk ? "RGB+CMYK" : rgb ? "RGB" : cmyk ? "CMYK" : "—" } });
  if (images > 0 && Number.isFinite(minImgDpi)) {
    const dpi = Math.round(minImgDpi);
    // a full-width image gives the lowest possible resolution; small images are placed smaller, so only flag very low values
    checks.push({ key: "resolution", status: dpi >= 150 ? "ok" : "warn", values: { dpi, images } });
  }
  return { kind: "pdf", checks, summary: summarize(checks) };
}

// ---------------------------------------------------------------- raster images
type ImgInfo = { w: number; h: number; dpi?: number; cmyk?: boolean };

export function imageInfo(b: Uint8Array): ImgInfo | null {
  const u32 = (i: number) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
  if (b[0] === 0x89 && b[1] === 0x50) {               // PNG: IHDR, optional pHYs (pixels per metre)
    const info: ImgInfo = { w: u32(16), h: u32(20) };
    for (let i = 8; i + 12 < b.length;) {
      const len = u32(i); const type = String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7]);
      if (type === "pHYs" && b[i + 16] === 1) info.dpi = Math.round(u32(i + 8) * 0.0254);
      if (type === "IDAT" || type === "IEND") break;
      i += 12 + len;
    }
    return info;
  }
  if (b[0] === 0xff && b[1] === 0xd8) {               // JPEG: JFIF density + SOFn size and components
    const info: Partial<ImgInfo> = {};
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1]; const len = (b[i + 2] << 8) | b[i + 3];
      if (m === 0xe0 && b[i + 4] === 0x4a && b[i + 11] === 1) info.dpi = (b[i + 12] << 8) | b[i + 13];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        info.h = (b[i + 5] << 8) | b[i + 6]; info.w = (b[i + 7] << 8) | b[i + 8]; info.cmyk = b[i + 9] === 4;
        return info as ImgInfo;
      }
      i += 2 + len;
    }
  }
  return null;
}

export function preflightImage(b: Uint8Array, mime: string, spec: Spec): Preflight {
  const checks: Check[] = [{ key: "format", status: "warn", values: { format: mime.split("/")[1].toUpperCase() } }];
  const info = imageInfo(b);
  if (!info || !info.w || !info.h) return { kind: "image", checks: [...checks, { key: "size", status: "info" }], summary: "warn" };
  if (spec.widthMm && spec.heightMm) {
    const W = spec.widthMm, H = spec.heightMm, b2 = spec.bleedMm;
    const landscape = info.w >= info.h; const exW = landscape ? Math.max(W, H) : Math.min(W, H); const exH = landscape ? Math.min(W, H) : Math.max(W, H);
    const ratio = info.w / info.h;
    const withBleed = Math.abs(ratio - (exW + 2 * b2) / (exH + 2 * b2)) < 0.012;
    const noBleed = Math.abs(ratio - exW / exH) < 0.012;
    checks.push({ key: "size", status: withBleed || noBleed ? "ok" : "fail", values: { found: `${info.w}×${info.h}px`, expected: `${W}×${H}` } });
    checks.push({ key: "bleed", status: withBleed ? "ok" : "warn", values: { found: withBleed ? b2 : 0, expected: b2 } });
    const dpi = Math.round(info.w / ((withBleed ? exW + 2 * b2 : exW) / 25.4));
    checks.push({ key: "resolution", status: dpi >= spec.minDpi ? "ok" : dpi >= 200 ? "warn" : "fail", values: { dpi, min: spec.minDpi } });
  } else {
    checks.push({ key: "size", status: "info", values: { found: `${info.w}×${info.h}px` } });
    if (info.dpi) checks.push({ key: "resolution", status: info.dpi >= spec.minDpi ? "ok" : "warn", values: { dpi: info.dpi, min: spec.minDpi } });
  }
  checks.push({ key: "color", status: info.cmyk ? "ok" : "warn", values: { mode: info.cmyk ? "CMYK" : "RGB" } });
  return { kind: "image", checks, summary: summarize(checks) };
}

export async function preflight(bytes: Uint8Array, mime: string, spec: Spec): Promise<Preflight | null> {
  if (mime === "application/pdf") return preflightPdf(bytes, spec);
  if (mime === "image/png" || mime === "image/jpeg") return preflightImage(bytes, mime, spec);
  return null;
}
