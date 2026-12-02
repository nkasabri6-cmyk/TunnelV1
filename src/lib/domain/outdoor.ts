/**
 * TUNNEL Outdoor — shared types and pure helpers (used on the server and in the browser).
 * Money is in agorot. The database (outdoor_quote) is the source of truth for prices; `estimate` mirrors it
 * so the map and the campaign tray can show totals instantly, and the server re-prices on submit.
 */
export type PublicSite = {
  id: string; org_id: string; vendor_slug: string; vendor_name: string; code: string; name: string; type_key: string; digital: boolean;
  city: string; address: string | null; lat: number | null; lng: number | null; facing: string | null; width_cm: number | null; height_cm: number | null;
  lit: boolean; slots: number; slot_seconds: number | null; hours: string | null; price_week: number; price_month: number; min_days: number;
  print_fee: number; install_fee: number; images: string[]; description: string | null;
};
export type SiteType = { key: string; name_he: string; name_ar: string; name_en: string; digital: boolean; sort: number };
export type CampaignItem = { site_id: string; starts: string; ends: string; print: boolean; install: boolean };

const DAY = 86400000;
export const isoDay = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (iso: string, n: number) => isoDay(new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY));
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY) + 1;

export type PriceRule = {
  id: string; org_id: string; name: string; kind: "season" | "holiday" | "duration" | "volume"; percent: number;
  starts: string | null; ends: string | null; min_days: number | null; min_sites: number | null; city: string | null; type_key: string | null;
};
export type RuleLine = { kind: PriceRule["kind"]; name: string; percent: number; amount: number; days?: number };
export type Estimate =
  | { ok: true; days: number; months: number; weeks: number; base: number; rules: RuleLine[]; space: number; print: number; install: number; total: number }
  | { ok: false; error: "dates" | "min_days" | "past"; min_days?: number };

/** PostgreSQL round(): halves away from zero. */
const pgRound = (x: number) => Math.sign(x) * Math.round(Math.abs(x) + 1e-9);

/**
 * Same algorithm as outdoor_quote() in the database: full 30-day months at the monthly price, the rest in started weeks;
 * then the best length-of-booking rule, every season/holiday rule by overlapping days, the best volume rule for `volume` sites.
 */
export function estimate(s: Pick<PublicSite, "org_id" | "city" | "type_key" | "price_week" | "price_month" | "min_days" | "print_fee" | "install_fee">,
  starts: string, ends: string, print: boolean, install: boolean, today = isoDay(new Date()), rules: PriceRule[] = [], volume = 1): Estimate {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(starts) || !/^\d{4}-\d{2}-\d{2}$/.test(ends) || ends < starts) return { ok: false, error: "dates" };
  if (starts < today) return { ok: false, error: "past" };
  const days = daysBetween(starts, ends);
  if (days < s.min_days) return { ok: false, error: "min_days", min_days: s.min_days };
  const months = Math.floor(days / 30);
  const weeks = Math.ceil((days - months * 30) / 7);
  const base = months * s.price_month + weeks * s.price_week;
  const mine = rules.filter((r) => r.org_id === s.org_id && (!r.city || r.city === s.city) && (!r.type_key || r.type_key === s.type_key));
  const out: RuleLine[] = [];
  const dur = mine.filter((r) => r.kind === "duration" && (r.min_days ?? 0) <= days).sort((a, b) => (b.min_days ?? 0) - (a.min_days ?? 0) || a.percent - b.percent)[0];
  if (dur) out.push({ kind: "duration", name: dur.name, percent: Number(dur.percent), amount: pgRound((base * Number(dur.percent)) / 100) });
  for (const r of mine.filter((x) => (x.kind === "season" || x.kind === "holiday") && x.starts! <= ends && x.ends! >= starts)
    .sort((a, b) => (a.starts! < b.starts! ? -1 : a.starts! > b.starts! ? 1 : a.name.localeCompare(b.name)))) {
    const ov = daysBetween(r.starts! > starts ? r.starts! : starts, r.ends! < ends ? r.ends! : ends);
    const amount = pgRound((((base * Number(r.percent)) / 100) * ov) / days);
    if (amount !== 0) out.push({ kind: r.kind, name: r.name, percent: Number(r.percent), amount, days: ov });
  }
  const vol = mine.filter((r) => r.kind === "volume" && (r.min_sites ?? 0) <= Math.max(volume, 1)).sort((a, b) => (b.min_sites ?? 0) - (a.min_sites ?? 0) || a.percent - b.percent)[0];
  if (vol) out.push({ kind: "volume", name: vol.name, percent: Number(vol.percent), amount: pgRound((base * Number(vol.percent)) / 100) });
  const space = Math.max(base + out.reduce((a, l) => a + l.amount, 0), 0);
  const p = print ? s.print_fee : 0, i = install ? s.install_fee : 0;
  return { ok: true, days, months, weeks, base, rules: out, space, print: p, install: i, total: space + p + i };
}

export const typeName = (t: SiteType | undefined, locale: string) => (t ? (locale === "ar" ? t.name_ar : locale === "en" ? t.name_en : t.name_he) : "");

// ---------------------------------------------------------------- import (Excel / CSV)
/** Import columns; headers are matched in Hebrew, Arabic or English. */
export const IMPORT_COLUMNS = [
  { key: "code", req: true, names: ["code", "קוד", "מספר שלט", "מזהה", "رمز"] },
  { key: "name", req: true, names: ["name", "שם", "שם השלט", "اسم"] },
  { key: "type", req: false, names: ["type", "סוג", "نوع"] },
  { key: "city", req: true, names: ["city", "עיר", "مدينة"] },
  { key: "address", req: false, names: ["address", "כתובת", "عنوان"] },
  { key: "lat", req: false, names: ["lat", "latitude", "קו רוחב", "خط العرض"] },
  { key: "lng", req: false, names: ["lng", "lon", "longitude", "קו אורך", "خط الطول"] },
  { key: "facing", req: false, names: ["facing", "כיוון", "اتجاه"] },
  { key: "width_cm", req: false, names: ["width_cm", "width", "רוחב", "عرض"] },
  { key: "height_cm", req: false, names: ["height_cm", "height", "גובה", "ارتفاع"] },
  { key: "lit", req: false, names: ["lit", "מואר", "תאורה", "مضاء"] },
  { key: "slots", req: false, names: ["slots", "משבצות", "מפרסמים במסך", "فتحات"] },
  { key: "price_week", req: true, names: ["price_week", "מחיר לשבוע", "שבוע", "سعر أسبوعي"] },
  { key: "price_month", req: false, names: ["price_month", "מחיר לחודש", "חודש", "سعر شهري"] },
  { key: "min_days", req: false, names: ["min_days", "מינימום ימים", "حد أدنى أيام"] },
  { key: "print_fee", req: false, names: ["print_fee", "הדפסה", "طباعة"] },
  { key: "install_fee", req: false, names: ["install_fee", "התקנה", "تركيب"] },
  { key: "status", req: false, names: ["status", "סטטוס", "حالة"] },
  { key: "listed", req: false, names: ["listed", "במרקטפלייס", "معروض"] },
  { key: "monthly_cost", req: false, names: ["monthly_cost", "עלות חודשית", "تكلفة شهرية"] },
  { key: "landowner", req: false, names: ["landowner", "בעל השטח", "مالك الأرض"] },
] as const;
export type ImportKey = (typeof IMPORT_COLUMNS)[number]["key"];
const MONEY: ImportKey[] = ["price_week", "price_month", "print_fee", "install_fee", "monthly_cost"];

const norm = (s: string) => s.trim().toLowerCase().replace(/[\s_"'״׳]+/g, " ");
export function mapHeaders(headers: string[]): (ImportKey | null)[] {
  return headers.map((h) => IMPORT_COLUMNS.find((c) => c.names.some((n) => norm(n) === norm(h)))?.key ?? null);
}

/** Minimal CSV parser (quotes, commas, CRLF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let cell = ""; let q = false;
  const t = text.replace(/^﻿/, "");
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; continue; }
    if (c === '"') q = true; else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

const TRUE = ["1", "true", "yes", "כן", "نعم", "y", "v", "✓"];
export type ImportRow = Partial<Record<ImportKey, string | number | boolean>>;
export type CheckedRow = { line: number; row: ImportRow; errors: string[] };

/** Turns sheet rows into import rows (prices typed in ₪ become agorot) and lists problems per row. */
export function checkImport(grid: (string | number | boolean | null)[][], typeKeys: string[]): { columns: (ImportKey | null)[]; rows: CheckedRow[]; missing: ImportKey[] } {
  const [head = [], ...body] = grid;
  const columns = mapHeaders(head.map((h) => String(h ?? "")));
  const missing = IMPORT_COLUMNS.filter((c) => c.req && !columns.includes(c.key)).map((c) => c.key);
  const seen = new Set<string>();
  const rows = body.slice(0, 5000).map((cells, i) => {
    const row: ImportRow = {}; const errors: string[] = [];
    columns.forEach((k, j) => {
      if (!k) return;
      const raw = cells[j]; if (raw === null || raw === undefined || String(raw).trim() === "") return;
      const s = String(raw).trim();
      if (MONEY.includes(k)) {
        const n = Number(s.replace(/[₪,\s]/g, ""));
        if (!Number.isFinite(n) || n < 0) errors.push(k); else row[k] = Math.round(n * 100);
      } else if (k === "lit" || k === "listed") row[k] = TRUE.includes(s.toLowerCase());
      else if (["lat", "lng", "width_cm", "height_cm", "slots", "min_days"].includes(k)) {
        const n = Number(s); if (!Number.isFinite(n)) errors.push(k); else row[k] = n;
      } else row[k] = s;
    });
    if (!row.code || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,23}$/.test(String(row.code))) errors.push("code");
    if (!row.name || String(row.name).length < 2) errors.push("name");
    if (!row.city) errors.push("city");
    if (!row.price_week || Number(row.price_week) < 100) errors.push("price_week");
    if (row.type && !typeKeys.includes(String(row.type))) errors.push("type");
    if (row.lat !== undefined && (Number(row.lat) < 29 || Number(row.lat) > 34)) errors.push("lat");
    if (row.lng !== undefined && (Number(row.lng) < 34 || Number(row.lng) > 36)) errors.push("lng");
    if (row.code) { if (seen.has(String(row.code))) errors.push("duplicate"); seen.add(String(row.code)); }
    return { line: i + 2, row, errors };
  });
  return { columns, rows, missing };
}

export const csvCell = (v: unknown) => { const s = v === null || v === undefined ? "" : String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
