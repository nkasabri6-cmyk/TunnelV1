/**
 * File rules shared by the browser (early feedback) and the server (authoritative).
 * The private bucket enforces the same MIME list and size; the server also checks the file's real bytes.
 */
export const MAX_FILE_BYTES = 100 * 1024 * 1024;

export const ALLOWED_MIME = [
  "application/pdf", "image/jpeg", "image/png", "image/webp", "image/gif", "image/tiff", "image/svg+xml",
  "application/postscript", "image/vnd.adobe.photoshop", "application/zip", "application/x-zip-compressed",
  "video/mp4", "video/quicktime", "audio/mpeg", "audio/wav", "text/plain", "text/csv",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "font/ttf", "font/otf", "font/woff", "font/woff2",
] as const;
export type AllowedMime = (typeof ALLOWED_MIME)[number];

/** Browsers often report "" or a generic type for design files; infer from the extension. */
const BY_EXT: Record<string, AllowedMime> = {
  pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif",
  tif: "image/tiff", tiff: "image/tiff", svg: "image/svg+xml", ai: "application/postscript", eps: "application/postscript",
  ps: "application/postscript", psd: "image/vnd.adobe.photoshop", zip: "application/zip", mp4: "video/mp4", mov: "video/quicktime",
  mp3: "audio/mpeg", wav: "audio/wav", txt: "text/plain", csv: "text/csv",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ttf: "font/ttf", otf: "font/otf", woff: "font/woff", woff2: "font/woff2",
};

export function resolveMime(name: string, reported: string): AllowedMime | null {
  if ((ALLOWED_MIME as readonly string[]).includes(reported)) return reported as AllowedMime;
  const ext = name.toLowerCase().split(".").pop() ?? "";
  return BY_EXT[ext] ?? null;
}

/** Keeps a readable, storage-safe name: letters (any script), digits, dot, dash, underscore. */
export function safeFileName(name: string): string {
  const cleaned = name.normalize("NFC").replace(/[/\\?%*:|"<>\u0000-\u001f]/g, "").replace(/\s+/g, "_").replace(/^\.+/, "");
  return (cleaned || "file").slice(0, 120);
}

/** Storage keys are ASCII-safe: keep the extension, replace the rest. */
export function storageKey(orgId: string, id: string, name: string): string {
  const ext = (name.toLowerCase().match(/\.([a-z0-9]{1,8})$/)?.[1]) ?? "bin";
  const base = name.replace(/\.[^.]*$/, "").normalize("NFKD").replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "file";
  return `${orgId}/${id}-${base}.${ext}`;
}

const starts = (b: Uint8Array, sig: number[], at = 0) => sig.every((v, i) => b[at + i] === v);
const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.slice(from, to));

/** True when the first bytes match the declared type. Unknown or mismatching content is rejected. */
export function contentMatches(mime: AllowedMime, head: Uint8Array): boolean {
  if (head.length === 0) return false;
  switch (mime) {
    case "application/pdf": return starts(head, [0x25, 0x50, 0x44, 0x46]); // %PDF
    case "image/png": return starts(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case "image/jpeg": return starts(head, [0xff, 0xd8, 0xff]);
    case "image/gif": return ascii(head, 0, 4) === "GIF8";
    case "image/webp": return ascii(head, 0, 4) === "RIFF" && ascii(head, 8, 12) === "WEBP";
    case "image/tiff": return starts(head, [0x49, 0x49, 0x2a, 0x00]) || starts(head, [0x4d, 0x4d, 0x00, 0x2a]);
    case "image/vnd.adobe.photoshop": return ascii(head, 0, 4) === "8BPS";
    case "application/postscript": // EPS/PS text, binary EPS, or PDF-compatible Illustrator files
      return ascii(head, 0, 4) === "%!PS" || starts(head, [0xc5, 0xd0, 0xd3, 0xc6]) || starts(head, [0x25, 0x50, 0x44, 0x46]);
    case "application/zip": case "application/x-zip-compressed":
    case "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
    case "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":
    case "application/vnd.openxmlformats-officedocument.presentationml.presentation":
      return starts(head, [0x50, 0x4b, 0x03, 0x04]);
    case "video/mp4": case "video/quicktime": return ascii(head, 4, 8) === "ftyp" || ["moov", "mdat", "wide", "free"].includes(ascii(head, 4, 8));
    case "audio/mpeg": return ascii(head, 0, 3) === "ID3" || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0);
    case "audio/wav": return ascii(head, 0, 4) === "RIFF" && ascii(head, 8, 12) === "WAVE";
    case "image/svg+xml": {
      const text = new TextDecoder().decode(head).toLowerCase();
      // SVG is served to browsers; scripts and event handlers are refused
      return text.includes("<svg") && !/<script|\son[a-z]+\s*=|javascript:/.test(text);
    }
    case "text/plain": case "text/csv": return !head.includes(0);
    case "font/ttf": return starts(head, [0x00, 0x01, 0x00, 0x00]) || ascii(head, 0, 4) === "true";
    case "font/otf": return ascii(head, 0, 4) === "OTTO";
    case "font/woff": return ascii(head, 0, 4) === "wOFF";
    case "font/woff2": return ascii(head, 0, 4) === "wOF2";
  }
}

export const formatBytes = (n: number, locale: string) => {
  const u = ["B", "KB", "MB", "GB"]; let i = 0; let v = n;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${new Intl.NumberFormat(locale === "ar" ? "ar-IL-u-nu-latn" : locale, { maximumFractionDigits: i ? 1 : 0 }).format(v)} ${u[i]}`;
};
