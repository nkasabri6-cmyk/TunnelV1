import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  locales: ["he", "ar", "en"],
  defaultLocale: "he",
  localePrefix: "as-needed",
  // Hebrew is the default for everyone; visitors switch language explicitly (choice is remembered by cookie)
  localeDetection: false,
});

export type Locale = (typeof routing.locales)[number];
export const RTL_LOCALES: Locale[] = ["he", "ar"];
export const dirFor = (l: Locale) => (RTL_LOCALES.includes(l) ? "rtl" : "ltr");
