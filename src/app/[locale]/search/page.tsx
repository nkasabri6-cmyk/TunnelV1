import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";
import { SearchBar } from "@/components/site/hero-search";
import { ProductGrid } from "@/components/store/product-grid";
import { Rail, VendorCard, WorkCard } from "@/components/feed/feed";
import { getCategoryTree } from "@/lib/data/catalog";
import { searchMarket, type SearchFilters } from "@/lib/data/search";
import { localName } from "@/lib/domain/localized";
import { REGIONS, isRegion } from "@/lib/domain/regions";
import { buttonClass } from "@/components/ui/button";
import { categoryArt } from "@/lib/media";

type SP = { q?: string; cat?: string; area?: string; max?: string; lead?: string; digital?: string; rating?: string; sort?: string };
const SORTS = ["relevance", "price", "rating", "fast"] as const;

export default async function SearchPage({ params, searchParams }: { params: Promise<{ locale: Locale }>; searchParams: Promise<SP> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const num = (v?: string, lo = 0, hi = 1e7) => { const n = Number(v); return v && Number.isFinite(n) && n > lo && n <= hi ? n : undefined; };
  const f: SearchFilters = {
    q: (sp.q ?? "").slice(0, 80).trim(), cat: sp.cat && /^[a-z0-9-]{1,60}$/.test(sp.cat) ? sp.cat : undefined, area: isRegion(sp.area) ? sp.area : undefined,
    max: num(sp.max, 0, 1e7), lead: num(sp.lead, 0, 365), digital: sp.digital === "1", rating: num(sp.rating, 0, 5),
    sort: (SORTS as readonly string[]).includes(sp.sort ?? "") ? (sp.sort as SearchFilters["sort"]) : "relevance",
  };
  const [t, th, tf, tree] = await Promise.all([getTranslations("search"), getTranslations("home"), getTranslations("feed"), getCategoryTree()]);
  const active = !!(f.q || f.cat || f.area || f.max || f.lead || f.digital || f.rating);
  const res = active ? await searchMarket(f, locale) : null;
  const action = locale === "he" ? "/search" : `/${locale}/search`;
  const nFilters = [f.cat, f.area, f.max, f.lead, f.digital, f.rating].filter(Boolean).length;
  const field = "h-11 w-full rounded-[12px] border border-line bg-paper px-3 text-base";

  const filters = (
    <form action={action} className="grid gap-4" aria-label={t("filters")}>
      {f.q && <input type="hidden" name="q" value={f.q} />}
      <label className="grid gap-1 text-sm font-semibold">{t("category")}
        <select name="cat" defaultValue={f.cat ?? ""} className={field}>
          <option value="">{t("any")}</option>
          {tree.map((c) => <option key={c.id} value={c.slug}>{localName(c, locale)}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-sm font-semibold">{t("area")}
        <select name="area" defaultValue={f.area ?? ""} className={field}>
          <option value="">{t("anywhere")}</option>
          {REGIONS.map((r) => <option key={r.key} value={r.key}>{tf(`region_${r.key}`)}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-sm font-semibold">{t("maxPrice")}
        <input type="number" name="max" min={1} max={10000000} inputMode="numeric" defaultValue={f.max ?? ""} placeholder="₪" className={field} />
      </label>
      <label className="grid gap-1 text-sm font-semibold">{t("leadTime")}
        <select name="lead" defaultValue={f.lead ? String(f.lead) : ""} className={field}>
          <option value="">{t("any")}</option>
          {[3, 7, 14, 30].map((d) => <option key={d} value={d}>{t("upToDays", { d })}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-sm font-semibold">{t("rating")}
        <select name="rating" defaultValue={f.rating ? String(f.rating) : ""} className={field}>
          <option value="">{t("any")}</option>
          <option value="4">4+ ★</option><option value="4.5">4.5+ ★</option>
        </select>
      </label>
      <label className="flex items-center gap-3 text-[0.95rem] font-semibold">
        <input type="checkbox" name="digital" value="1" defaultChecked={f.digital} className="size-5 accent-[var(--color-tunnel)]" />{t("digitalOnly")}
      </label>
      <label className="grid gap-1 text-sm font-semibold">{t("sort")}
        <select name="sort" defaultValue={f.sort} className={field}>
          {SORTS.map((s) => <option key={s} value={s}>{t(`sort_${s}`)}</option>)}
        </select>
      </label>
      <div className="flex flex-wrap gap-2">
        <button className={buttonClass("primary")}>{t("apply")}</button>
        {nFilters > 0 && <Link href={f.q ? `/search?q=${encodeURIComponent(f.q)}` : "/search"} className={buttonClass("quiet")}>{t("clear")}</Link>}
      </div>
    </form>
  );

  return (
    <>
      <SiteHeader search={false} />
      <main id="main" className="mx-auto max-w-[1240px] px-5 pb-24 sm:px-8">
        <div className="mt-5 max-w-2xl">
          <SearchBar action={action} label={th("searchLabel")} placeholder={th("searchPlaceholder")} cta={th("searchCta")} defaultValue={f.q} size="md" />
        </div>

        <div className="mt-6 lg:grid lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-10">
          <aside className="hidden lg:block">
            <div className="sticky top-24 rounded-[20px] bg-cream p-5">{filters}</div>
          </aside>
          <div className="min-w-0">
            <details className="mb-5 rounded-[18px] bg-cream lg:hidden" open={false}>
              <summary className="flex h-12 cursor-pointer list-none items-center justify-between px-4 font-bold">
                {t("filters")}{nFilters > 0 && <span className="rounded-full bg-tunnel px-2.5 py-0.5 text-sm text-paper">{nFilters}</span>}
              </summary>
              <div className="px-4 pb-4">{filters}</div>
            </details>

            <h1 className="text-[clamp(1.6rem,4vw,2.2rem)] font-black leading-tight">
              {f.q ? t("resultsFor", { q: f.q }) : t("title")}
            </h1>
            {res && <p className="mt-1 text-ink-soft">{t("count", { count: res.total })}</p>}

            {!active && (
              <>
                <p className="mt-2 text-ink-soft">{t("empty")}</p>
                <ul className="mt-6 grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
                  {tree.slice(0, 12).map((c) => (
                    <li key={c.id}><Link href={`/c/${c.slug}`} className="group grid gap-2 text-center text-sm font-semibold">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={categoryArt(c.slug)} alt="" className="aspect-square w-full rounded-[18px] bg-cream object-contain p-2 transition-transform group-hover:scale-[1.03]" />
                      {localName(c, locale)}</Link></li>
                  ))}
                </ul>
              </>
            )}

            {res && res.categories.length > 0 && (
              <ul className="-mx-5 mt-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0" aria-label={t("categories")}>
                {res.categories.map((c) => (
                  <li key={c.id} className="shrink-0"><Link href={`/c/${c.slug}`} className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-full bg-paper px-4 font-semibold ring-1 ring-line hover:ring-tunnel">
                    {localName(c, locale)}{c.parent && <span className="text-sm font-normal text-ink-soft">· {localName(c.parent, locale)}</span>}</Link></li>
                ))}
              </ul>
            )}

            {res && res.vendors.length > 0 && (
              <div className="mt-8"><Rail id="r-vendors" title={t("businesses")} count={res.vendors.length}>{res.vendors.map((v) => <VendorCard key={v.id} v={v} />)}</Rail></div>
            )}

            {res && res.products.length > 0 && (
              <section aria-labelledby="r-products" className="mt-8">
                <h2 id="r-products" className="text-xl font-extrabold">{t("products")}</h2>
                <div className="mt-4"><ProductGrid items={res.products} locale={locale} /></div>
              </section>
            )}

            {res && res.works.length > 0 && (
              <div className="mt-8"><Rail id="r-works" title={t("works")} count={res.works.length}>{res.works.map((w) => <WorkCard key={w.id} w={w} />)}</Rail></div>
            )}

            {res && res.total === 0 && res.vendors.length === 0 && res.works.length === 0 && (
              <section className="mt-8 rounded-[24px] bg-wine p-6 text-paper sm:p-8">
                <h2 className="text-2xl font-black">{t("nothingTitle")}</h2>
                <p className="mt-2 max-w-[56ch] text-paper/85">{t("nothingBody")}</p>
                <div className="mt-5 flex flex-wrap gap-2">
                  <Link href="/request" className={buttonClass("inverse")}>{t("requestQuote")}</Link>
                  {nFilters > 0 && <Link href={f.q ? `/search?q=${encodeURIComponent(f.q)}` : "/search"} className="inline-flex h-12 items-center rounded-full px-5 font-semibold text-paper ring-1 ring-paper/40 hover:bg-paper/10">{t("clear")}</Link>}
                </div>
              </section>
            )}
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
