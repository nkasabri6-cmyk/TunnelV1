import type { Locale } from "@/i18n/routing";

type Trilingual = { name_he: string; name_ar: string; name_en: string };
export const localName = (row: Trilingual, locale: Locale) =>
  locale === "ar" ? row.name_ar : locale === "en" ? row.name_en : row.name_he;
