import type { Locale } from "@/i18n/routing";

type L10n = { he: string; ar?: string; en?: string };
type Choice = { value: string; label: L10n };
type Option = { key: string; type: "select" | "boolean" | "number"; label: L10n; choices?: Choice[] };
type BriefField = { key: string; type: string; label: L10n; choices?: Choice[] };
export type SpecSnapshot = { options?: Option[]; unit?: string; brief_fields?: BriefField[] };

const pick = (l: L10n | undefined, locale: Locale) => (l ? l[locale] || l.he || l.en || "" : "");

/** Turns a stored selection into readable "label: value" pairs using the snapshot taken when the order was placed. */
export function describeSelection(
  selection: { quantity?: number; width?: number; height?: number; date?: string; options?: Record<string, unknown> },
  spec: SpecSnapshot, locale: Locale, words: { quantity: string; size: string; yes: string; date?: string },
): { label: string; value: string }[] {
  const out: { label: string; value: string }[] = [];
  const nf = new Intl.NumberFormat(locale === "ar" ? "ar-IL-u-nu-latn" : locale);
  if (selection.date && /^\d{4}-\d{2}-\d{2}$/.test(selection.date)) {
    out.push({ label: words.date ?? "📅", value: new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${selection.date}T00:00:00Z`)) });
  }
  if (selection.quantity !== undefined) out.push({ label: words.quantity, value: nf.format(selection.quantity) });
  if (selection.width !== undefined) out.push({ label: words.size, value: `${nf.format(selection.width)}${selection.height !== undefined ? ` × ${nf.format(selection.height)}` : ""} cm` });
  for (const [key, raw] of Object.entries(selection.options ?? {})) {
    if (raw === undefined || raw === "" || raw === false) continue;
    const opt = spec.options?.find((o) => o.key === key);
    if (!opt) { out.push({ label: key, value: String(raw) }); continue; }
    const value = opt.type === "select" ? pick(opt.choices?.find((c) => c.value === raw)?.label, locale) || String(raw)
      : opt.type === "boolean" ? words.yes : nf.format(Number(raw));
    out.push({ label: pick(opt.label, locale), value });
  }
  return out;
}

/** Brief answers with the question text and chosen labels. */
export function describeBrief(brief: Record<string, unknown>, spec: SpecSnapshot, locale: Locale): { label: string; value: string }[] {
  return Object.entries(brief).filter(([, v]) => v !== undefined && v !== "" && !(Array.isArray(v) && !v.length)).map(([key, v]) => {
    const f = spec.brief_fields?.find((x) => x.key === key);
    const label = f ? pick(f.label, locale) : key;
    const one = (x: unknown) => pick(f?.choices?.find((c) => c.value === x)?.label, locale) || String(x);
    return { label, value: Array.isArray(v) ? v.map(one).join(", ") : one(v) };
  });
}
