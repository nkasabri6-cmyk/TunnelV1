import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { shekel } from "@/lib/domain/pricing";
import { offeringText } from "@/lib/domain/offering-text";
import { portfolioUrl } from "@/lib/data/portfolio";
import { REGIONS } from "@/lib/domain/regions";
import { setArea, toggleFavorite } from "@/lib/actions/home";

export type VendorCardData = { id: string; slug: string; name: string; types: string[]; tagline: string | null; areas: string[] | null;
  rating: number | null; reviews: number; cover: string | null; offerings: number };
export type OfferingCardData = { id: string; slug: string; title: string; translations: Record<string, { title?: string; summary?: string }>; content_locale: string;
  kind: string; price_from: number | null; mode: string; lead: number; vendor_slug: string; vendor_name: string };
export type WorkCardData = { id: string; title: string; image: string; vendor_slug: string; vendor_name: string };

/** A horizontal, snap-scrolling row (Wolt-style). Renders nothing when empty. */
export function Rail({ id, title, note, children, count }: { id: string; title: string; note?: string; children: React.ReactNode; count: number }) {
  if (count === 0) return null;
  return (
    <section aria-labelledby={id} className="mt-12">
      <div className="mx-auto flex max-w-[1240px] flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 sm:px-8">
        <h2 id={id} className="text-2xl font-extrabold sm:text-[1.7rem]">{title}</h2>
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
    <div aria-hidden className="grid aspect-[2/1] w-full place-items-center bg-tunnel-tint">
      <span className="text-5xl font-black text-tunnel">{letter}</span>
    </div>
  );
}

export async function VendorCard({ v, fav, back }: { v: VendorCardData; fav?: boolean; back?: string }) {
  const t = await getTranslations("feed");
  const tb = await getTranslations("businessTypes");
  const types = v.types.filter((x) => x !== "customer").map((x) => tb(x)).join(" · ");
  return (
    <li className="relative w-[15.5rem] shrink-0 snap-start sm:w-[17rem]">
      <Link href={`/v/${v.slug}`} className="group block overflow-hidden rounded-[var(--radius-panel)] bg-sheet ring-1 ring-line hover:ring-tunnel">
        {v.cover
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={portfolioUrl(v.cover)} alt="" loading="lazy" className="aspect-[4/3] w-full object-cover" />
          : <Monogram name={v.name} />}
        <div className="grid gap-1 p-4">
          <span className="truncate text-lg font-extrabold group-hover:text-tunnel">{v.name}</span>
          <span className="truncate text-sm text-ink-soft">{types}</span>
          <span className="flex items-center gap-2 text-sm">
            {v.reviews > 0
              ? <><span aria-hidden className="text-tunnel">★</span><span className="font-bold tabular-nums">{Number(v.rating).toFixed(1)}</span><span className="text-ink-soft">({t("reviewsShort", { count: v.reviews })})</span></>
              : <span className="rounded-full bg-tunnel-tint px-2 py-0.5 text-xs font-bold text-tunnel">{t("noReviewsYet")}</span>}
            {v.offerings > 0 && <span className="ms-auto text-ink-soft">{t("offeringsCount", { count: v.offerings })}</span>}
          </span>
        </div>
      </Link>
      {back !== undefined && <FavoriteButton org={v.id} on={!!fav} back={back} floating />}
    </li>
  );
}

export async function OfferingCard({ o, locale }: { o: OfferingCardData; locale: Locale }) {
  const t = await getTranslations("store");
  const tf = await getTranslations("feed");
  const txt = offeringText(o, locale);
  return (
    <li className="w-[15.5rem] shrink-0 snap-start sm:w-[17rem]">
      <Link href={`/v/${o.vendor_slug}/${o.slug}`} className="group grid h-full content-between gap-6 rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line hover:ring-tunnel">
        <span>
          <span lang={txt.lang} className="line-clamp-2 text-lg font-extrabold leading-snug group-hover:text-tunnel">{txt.title}</span>
          <span className="mt-1 block truncate text-sm text-ink-soft">{tf("by", { name: o.vendor_name })}</span>
        </span>
        <span className="flex items-baseline justify-between gap-2">
          {o.mode === "quote" || o.price_from === null
            ? <span className="font-semibold text-tunnel">{t("byQuote")}</span>
            : <span className="font-bold">{t("from")} <span dir="ltr">{shekel(o.price_from, locale)}</span></span>}
          <span className="text-sm text-ink-soft">{t("leadDays", { count: o.lead })}</span>
        </span>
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
    <form action={toggleFavorite} className={floating ? "absolute end-3 top-3" : ""}>
      <input type="hidden" name="org" value={org} /><input type="hidden" name="on" value={on ? "false" : "true"} /><input type="hidden" name="back" value={back} />
      <button aria-pressed={on} aria-label={on ? t("saved") : t("save")} title={on ? t("saved") : t("save")}
        className={`grid size-11 place-items-center rounded-full text-xl shadow-sm ring-1 transition-colors ${on ? "bg-tunnel text-paper ring-tunnel" : "bg-sheet/95 text-tunnel ring-line hover:bg-tunnel-tint"}`}>
        <span aria-hidden>{on ? "♥" : "♡"}</span>
      </button>
    </form>
  );
}

export async function AreaPicker({ current }: { current?: string }) {
  const t = await getTranslations("feed");
  const chip = (onChip: boolean) => `h-10 shrink-0 rounded-full px-4 text-[0.95rem] font-semibold transition-colors ${onChip ? "bg-ink text-paper" : "bg-sheet ring-1 ring-line hover:bg-tunnel-tint"}`;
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
