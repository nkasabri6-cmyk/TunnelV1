import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { shekel } from "@/lib/domain/pricing";
import { offeringText } from "@/lib/domain/offering-text";
import { getCategoryTree } from "@/lib/data/catalog";
import { categoryArt, mediaUrl } from "@/lib/media";
import type { Listing } from "@/lib/data/store";
import { dealFor, publicDeals } from "@/lib/data/deals";

/** Products as image cards (2 columns on phones): photo or the category illustration, title, seller, clear price. */
export async function ProductGrid({ items, locale, showVendor = true }: { items: Listing[]; locale: Locale; showVendor?: boolean }) {
  const t = await getTranslations("store");
  const tree = await getCategoryTree();
  const top = new Map(tree.flatMap((c) => [[c.id, c.slug] as const, ...c.children.map((s) => [s.id, c.slug] as const)]));
  const deals = await publicDeals([...new Set(items.map((i) => i.vendor_id))]);
  const tp = await getTranslations("promo");
  return (
    <ul className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4">
      {items.map((i) => {
        const txt = offeringText(i, locale);
        return (
          <li key={i.id}>
            <Link href={`/v/${i.vendor_slug}/${i.slug}`} className="group relative block">
              {(() => { const d = dealFor(deals, i.vendor_id, i.id); return d ? (
                <span className="absolute start-2 top-2 z-10 rounded-full bg-wine px-2.5 py-1 text-xs font-bold text-paper shadow">
                  {d.kind === "percent" ? tp("off", { n: d.value }) : tp("offAmount", { amount: shekel(d.value, locale) })}</span>) : null; })()}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={mediaUrl(i.cover_path) ?? categoryArt(top.get(i.category_id))} alt="" loading="lazy"
                className="aspect-[4/3] w-full rounded-[18px] bg-cream object-cover transition-transform duration-300 group-hover:scale-[1.02]" />
              <span lang={txt.lang} className="mt-2.5 line-clamp-2 block px-0.5 font-bold leading-snug group-hover:text-tunnel">{txt.title}</span>
              {showVendor && <span className="block truncate px-0.5 text-sm text-ink-soft">{i.vendor_name}</span>}
              <span className="mt-1 flex flex-wrap items-baseline justify-between gap-x-2 px-0.5">
                {i.pricing_mode === "quote" || i.price_from === null
                  ? <span className="text-[0.95rem] font-bold text-wine">{t("byQuote")}</span>
                  : <span className="font-extrabold">{t("from")} <span dir="ltr">{shekel(i.price_from, locale)}</span></span>}
                <span className="text-xs text-ink-soft">{t("leadDays", { count: i.lead_time_days })}</span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
