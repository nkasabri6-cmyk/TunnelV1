import type { Locale } from "@/i18n/routing";

type Row = { title: string; summary?: string | null; content_locale: string; translations?: Record<string, { title?: string; summary?: string }> | null };
/** Vendor content is written in one language; show a translation when the vendor provided one. */
export function offeringText(row: Row, locale: Locale) {
  const tr = row.content_locale === locale ? null : row.translations?.[locale];
  return {
    title: tr?.title || row.title,
    summary: tr?.summary || row.summary || "",
    lang: tr?.title ? locale : (row.content_locale as Locale),
  };
}
