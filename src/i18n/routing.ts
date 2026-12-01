import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  locales: ["he", "ar", "en"],
  defaultLocale: "he",
  localePrefix: "as-needed",
});

export type Locale = (typeof routing.locales)[number];
export const RTL_LOCALES: Locale[] = ["he", "ar"];
export const dirFor = (l: Locale) => (RTL_LOCALES.includes(l) ? "rtl" : "ltr");
