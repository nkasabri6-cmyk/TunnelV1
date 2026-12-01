import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { shekel } from "@/lib/domain/pricing";
import { offeringText } from "@/lib/domain/offering-text";
import type { Listing } from "@/lib/data/store";

/** Listings as a typographic price list (title · vendor · from-price), not a card grid. */
export async function OfferingList({ items, locale, showVendor = true }: { items: Listing[]; locale: Locale; showVendor?: boolean }) {
  const t = await getTranslations("store");
  return (
    <ul className="divide-y divide-line border-y border-line">
      {items.map((i) => {
        const txt = offeringText(i, locale);
        return (
          <li key={i.id}>
            <Link href={`/v/${i.vendor_slug}/${i.slug}`} className="group grid gap-1 py-5 sm:grid-cols-[1fr_auto] sm:items-baseline sm:gap-6">
              <span>
                <span lang={txt.lang} className="text-xl font-extrabold group-hover:text-tunnel">{txt.title}</span>
                {showVendor && <span className="ms-3 text-ink-soft">{i.vendor_name}</span>}
                {txt.summary && <span lang={txt.lang} className="mt-1 block max-w-[70ch] text-ink-soft">{txt.summary}</span>}
              </span>
              <span className="text-start sm:text-end">
                {i.pricing_mode === "quote" || i.price_from === null
                  ? <span className="font-semibold text-tunnel">{t("byQuote")}</span>
                  : <span className="font-bold">{t("from")} <span dir="ltr">{shekel(i.price_from, locale)}</span></span>}
                <span className="block text-sm text-ink-soft">{t("leadDays", { count: i.lead_time_days })}</span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
