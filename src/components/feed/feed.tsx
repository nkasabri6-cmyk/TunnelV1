import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { shekel } from "@/lib/domain/pricing";
import { offeringText } from "@/lib/domain/offering-text";
import { portfolioUrl } from "@/lib/data/portfolio";
import { categoryArt, mediaUrl } from "@/lib/media";
import { IconHeart, IconStar } from "@/components/ui/icons";
import { REGIONS } from "@/lib/domain/regions";
import { setArea, toggleFavorite } from "@/lib/actions/home";

export type VendorCardData = { id: string; slug: string; name: string; types: string[]; tagline: string | null; areas: string[] | null;
  rating: number | null; reviews: number; cover: string | null; logo?: string | null; offerings: number };
export type OfferingCardData = { id: string; slug: string; title: string; translations: Record<string, { title?: string; summary?: string }>; content_locale: string;
  kind: string; price_from: number | null; mode: string; lead: number; vendor_slug: string; vendor_name: string;
  cover?: string | null; vendor_logo?: string | null; top_slug?: string | null };
export type WorkCardData = { id: string; title: string; image: string; vendor_slug: string; vendor_name: string };

/** A horizontal, snap-scrolling row (Wolt-style). Renders nothing when empty. */
export function Rail({ id, title, note, children, count }: { id: string; title: string; note?: string; children: React.ReactNode; count: number }) {
  if (count === 0) return null;
  return (
    <section aria-labelledby={id} className="mt-12 sm:mt-16">
      <div className="mx-auto flex max-w-[1240px] flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 sm:px-8">
        <h2 id={id} className="tn-short text-[1.35rem] font-bold sm:text-2xl">{title}</h2>
        {note && <p className="text-sm text-ink-soft">{note}</p>}
      </div>
      <ul className="mx-auto mt-4 flex max-w-[1240px] snap-x snap-mandatory gap-4 overflow-x-auto scroll-px-5 px-5 pb-3 [scrollbar-width:thin] sm:scroll-px-8 sm:px-8">
        {children}
      </ul>
    </section>
  );
}

function Monogram({ name }: { name: string }) {
  const letter = name.trim()[0] ?? "·";
  return (
    <div aria-hidden className="grid aspect-[16/10] w-full place-items-center bg-cream">
      <span className="text-5xl font-bold text-ink-soft/60">{letter}</span>
    </div>
  );
}

export async function VendorCard({ v, fav, back }: { v: VendorCardData; fav?: boolean; back?: string }) {
  const t = await getTranslations("feed");
  const tb = await getTranslations("businessTypes");
  const types = v.types.filter((x) => x !== "customer").map((x) => tb(x)).join(" · ");
  const cover = mediaUrl(v.cover);
  const logo = mediaUrl(v.logo);
  return (
    <li className="relative w-[17rem] shrink-0 snap-start sm:w-[19rem]">
      <Link href={`/v/${v.slug}`} className="group block">
        <div className="relative">
          <span className="block overflow-hidden rounded-[16px] bg-cream">
            {cover
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={cover} alt="" loading="lazy" className="aspect-[16/10] w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]" />
              : <Monogram name={v.name} />}
          </span>
          {logo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt="" loading="lazy" className="absolute -bottom-4 start-3 size-11 rounded-[12px] shadow-[0_2px_8px_rgb(34_34_34/0.18)] ring-2 ring-paper" />
          )}
        </div>
        <div className={`grid gap-0.5 px-0.5 ${logo ? "pt-6" : "pt-3"}`}>
          <span className="flex items-baseline justify-between gap-2">
            <span className="truncate text-[1.02rem] font-bold group-hover:text-tunnel">{v.name}</span>
            {v.reviews > 0
              ? <span className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold"><IconStar className="size-3.5" />{Number(v.rating).toFixed(1)}<span className="font-normal text-ink-soft">({v.reviews})</span></span>
              : <span className="shrink-0 text-xs font-semibold text-ink-soft">{t("noReviewsYet")}</span>}
          </span>
          <span className="truncate text-sm text-ink-soft">{types}{v.offerings > 0 ? ` · ${t("offeringsCount", { count: v.offerings })}` : ""}</span>
        </div>
      </Link>
      {back !== undefined && <FavoriteButton org={v.id} on={!!fav} back={back} floating />}
    </li>
  );
}

export async function OfferingCard({ o, locale, badge }: { o: OfferingCardData; locale: Locale; badge?: string }) {
  const t = await getTranslations("store");
  const txt = offeringText(o, locale);
  const img = mediaUrl(o.cover) ?? categoryArt(o.top_slug);
  const logo = mediaUrl(o.vendor_logo);
  return (
    <li className="w-[13.5rem] shrink-0 snap-start sm:w-[15rem]">
      <Link href={`/v/${o.vendor_slug}/${o.slug}`} className="group relative block">
        {badge && <span className="absolute start-2.5 top-2.5 z-10 rounded-full bg-wine px-2.5 py-1 text-xs font-bold text-paper">{badge}</span>}
        <span className="block overflow-hidden rounded-[16px] bg-cream">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={img} alt="" loading="lazy" className="aspect-[4/3] w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]" />
        </span>
        <div className="px-1 pt-2.5">
          <span lang={txt.lang} className="line-clamp-2 font-bold leading-snug group-hover:text-tunnel">{txt.title}</span>
          <span className="mt-1 flex items-center gap-1.5 text-sm text-ink-soft">
            {logo && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logo} alt="" className="size-5 rounded-md" />
            )}
            <span className="truncate">{o.vendor_name}</span>
          </span>
          <span className="mt-1.5 flex items-baseline justify-between gap-2">
            {o.mode === "quote" || o.price_from === null
              ? <span className="text-[0.95rem] font-semibold text-ink-soft">{t("byQuote")}</span>
              : <span className="font-bold">{t("from")} <span dir="ltr">{shekel(o.price_from, locale)}</span></span>}
            <span className="text-xs text-ink-soft">{t("leadDays", { count: o.lead })}</span>
          </span>
        </div>
      </Link>
    </li>
  );
}

export function WorkCard({ w }: { w: WorkCardData }) {
  return (
    <li className="w-[13rem] shrink-0 snap-start sm:w-[15rem]">
      <Link href={`/v/${w.vendor_slug}#work`} className="group block">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={portfolioUrl(w.image)} alt={w.title} loading="lazy" className="aspect-square w-full rounded-[var(--radius-panel)] object-cover ring-1 ring-line group-hover:ring-tunnel" />
        <span className="mt-2 block truncate font-semibold group-hover:text-tunnel">{w.title}</span>
        <span className="block truncate text-sm text-ink-soft">{w.vendor_name}</span>
      </Link>
    </li>
  );
}

export async function FavoriteButton({ org, on, back, floating = false }: { org: string; on: boolean; back: string; floating?: boolean }) {
  const t = await getTranslations("feed");
  return (
    <form action={toggleFavorite} className={floating ? "absolute end-2.5 top-2.5" : ""}>
      <input type="hidden" name="org" value={org} /><input type="hidden" name="on" value={on ? "false" : "true"} /><input type="hidden" name="back" value={back} />
      <button aria-pressed={on} aria-label={on ? t("saved") : t("save")} title={on ? t("saved") : t("save")}
        className={`grid size-9 place-items-center rounded-full bg-paper/95 shadow-[0_1px_6px_rgb(34_34_34/0.2)] transition-transform hover:scale-105 ${on ? "text-wine" : "text-ink"}`}>
        <IconHeart className="size-5" filled={on} />
      </button>
    </form>
  );
}

export async function AreaPicker({ current }: { current?: string }) {
  const t = await getTranslations("feed");
  const chip = (onChip: boolean) => `h-10 shrink-0 rounded-full px-4 text-[0.95rem] font-semibold transition-colors ${onChip ? "bg-ink text-paper" : "bg-paper ring-1 ring-line hover:ring-ink"}`;
  return (
    <form action={setArea} className="mx-auto max-w-[1240px] px-5 sm:px-8">
      {/* min-w-0: a fieldset is min-content wide by default, which would push the whole page sideways */}
      <fieldset className="min-w-0">
        <legend className="text-sm font-semibold text-ink-soft">{current ? t("areaLabel") : t("areaPick")}</legend>
        <div className="-mx-5 mt-2 flex gap-2 overflow-x-auto px-5 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
          {REGIONS.map((r) => (
            <button key={r.key} name="area" value={r.key} aria-pressed={current === r.key} className={chip(current === r.key)}>{t(`region_${r.key}`)}</button>
          ))}
          {current && <button name="area" value="" className={chip(false)}>{t("areaNone")}</button>}
        </div>
      </fieldset>
    </form>
  );
}
