"use client";
import { useLocale, useTranslations } from "next-intl";
import { useParams } from "next/navigation";
import { usePathname, useRouter } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import { useTransition } from "react";

const LABELS: Record<Locale, string> = { he: "עברית", ar: "العربية", en: "English" };

export function LocaleSwitcher({ tone = "ink" }: { tone?: "ink" | "paper" }) {
  const t = useTranslations("nav");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const pathname = usePathname();
  const params = useParams();
  const [pending, start] = useTransition();
  return (
    <label className={`inline-flex items-center gap-2 ${tone === "paper" ? "text-paper" : "text-ink"}`}>
      <span className="sr-only">{t("language")}</span>
      <select
        value={locale}
        disabled={pending}
        onChange={(e) =>
          start(() =>
            // @ts-expect-error params are passed through unchanged for dynamic routes
            router.replace({ pathname, params }, { locale: e.target.value as Locale }),
          )
        }
        className="h-10 cursor-pointer rounded-[var(--radius-chip)] border border-current/25 bg-transparent px-3 text-base font-medium"
      >
        {routing.locales.map((l) => (
          <option key={l} value={l} lang={l} className="text-ink">{LABELS[l]}</option>
        ))}
      </select>
    </label>
  );
}
