import { hasOutdoor } from "@/lib/data/features";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { SiteBanners } from "@/components/site/banner";
import type { Locale } from "@/i18n/routing";
import { buttonClass } from "@/components/ui/button";
import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";
import { getCategory } from "@/lib/data/catalog";
import { createClient } from "@/lib/supabase/server";
import { listings } from "@/lib/data/store";
import { ProductGrid } from "@/components/store/product-grid";
import { categoryArt } from "@/lib/media";
import { localName } from "@/lib/domain/localized";

type P = { params: Promise<{ locale: Locale; slug: string }>; searchParams?: Promise<Record<string, string | undefined>> };
type Facet = { offering_id: string; option_key: string; option_label: Record<string, string>; choice_value: string; choice_label: Record<string, string> };
const SORTS = ["new", "price_asc", "price_desc", "fast"] as const;

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { locale, slug } = await params;
  const found = await getCategory(slug);
  return found ? { title: localName(found.category, locale) } : {};
}

export default async function CategoryPage({ params, searchParams }: P) {
  const { locale, slug } = await params;
  const sp = (await searchParams) ?? {};
  setRequestLocale(locale);
  const found = await getCategory(slug);
  if (!found) notFound();
  const { category, parent, children } = found;
  const t = await getTranslations("category");
  const all = await listings({ category: category.id, limit: 200 });
  // 6.1: filters from what this category's products really offer (absent before M62 → only price, time and sort)
  const supabase = await createClient();
  const { data: facetRows } = await supabase.rpc("public_category_facets", { p_category: category.id });
  const facets = new Map<string, { label: string; choices: Map<string, { label: string; ids: Set<string> }> }>();
  for (const r of ((facetRows ?? []) as Facet[]).filter((r) => r.option_key !== "rush")) {
    const f = facets.get(r.option_key) ?? { label: r.option_label?.[locale] || r.option_label?.he || r.option_key, choices: new Map() };
    const c = f.choices.get(r.choice_value) ?? { label: r.choice_label?.[locale] || r.choice_label?.he || r.choice_value, ids: new Set<string>() };
    c.ids.add(r.offering_id); f.choices.set(r.choice_value, c); facets.set(r.option_key, f);
  }
  const attrs = [...facets.entries()].filter(([, f]) => f.choices.size >= 2).sort((a, b) => b[1].choices.size - a[1].choices.size).slice(0, 4);
  const max = Number(sp.max) > 0 ? Number(sp.max) : null;
  const lead = Number(sp.lead) > 0 ? Number(sp.lead) : null;
  const sort = (SORTS as readonly string[]).includes(sp.sort ?? "") ? sp.sort! : "new";
  const chosen = attrs.map(([k, f]) => [k, sp[`o_${k}`], f] as const).filter(([, v, f]) => v && f.choices.has(v));
  let items = all.filter((i) => (max === null || (i.price_from !== null && i.price_from <= max * 100)) && (lead === null || i.lead_time_days <= lead)
    && chosen.every(([, v, f]) => f.choices.get(v!)!.ids.has(i.id)));
  if (sort === "price_asc") items = [...items].sort((a, b) => (a.price_from ?? Infinity) - (b.price_from ?? Infinity));
  if (sort === "price_desc") items = [...items].sort((a, b) => (b.price_from ?? -1) - (a.price_from ?? -1));
  if (sort === "fast") items = [...items].sort((a, b) => a.lead_time_days - b.lead_time_days);
  const nFilters = (max ? 1 : 0) + (lead ? 1 : 0) + chosen.length;
  const tf = await getTranslations("catFilters");
  const field = "h-11 w-full rounded-[12px] border border-line bg-paper px-3 text-[0.95rem]";

  const ta = await getTranslations("app");
  const tq = await getTranslations("orders");
  const to = await getTranslations("outdoor");
  const art = categoryArt(category.slug === "billboards" ? "billboards" : (parent ?? category).slug);
  const siblings = parent ? (await getCategory(parent.slug))!.children : children;

  return (
    <>
      <SiteHeader />
      <main id="main" className="pb-24">
        <section>
          <div className="mx-auto grid max-w-[1240px] items-center gap-4 px-5 pt-5 pb-4 sm:px-8 sm:pt-8 md:grid-cols-[1fr_16rem]">
            <div className="min-w-0">
              <nav aria-label="breadcrumb" className="text-sm text-ink-soft">
                <ol className="flex flex-wrap gap-2">
                  <li><Link href="/" className="hover:text-tunnel">{t("breadcrumbHome")}</Link></li>
                  {parent && (<><li aria-hidden>/</li><li><Link href={`/c/${parent.slug}`} className="hover:text-tunnel">{localName(parent, locale)}</Link></li></>)}
                </ol>
              </nav>
              <h1 className="mt-3 text-[clamp(2rem,6vw,3.2rem)] font-extrabold leading-tight tracking-[-0.01em]">{localName(category, locale)}</h1>
              <p className="mt-2 text-ink-soft">{t(`kind_${category.offering_kind}`)}</p>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={art} alt="" className="hidden w-full rounded-[20px] bg-cream p-3 md:block" />
          </div>
          <SiteBanners placement="category" categoryId={category.id} locale={locale} className="mx-auto max-w-[1240px] px-5 pb-4 sm:px-8" />
          {siblings.length > 0 && (
            <nav aria-label={t("subcategories")} className="mx-auto max-w-[1240px] pb-4">
              <ul className="flex gap-2 overflow-x-auto px-5 pb-1 sm:px-8">
                {siblings.map((c) => (
                  <li key={c.id}>
                    <Link href={`/c/${c.slug}`} aria-current={c.id === category.id ? "page" : undefined}
                      className={`inline-flex h-10 items-center whitespace-nowrap rounded-full px-4 text-[0.95rem] font-semibold transition-colors ${c.id === category.id ? "bg-ink text-paper" : "bg-paper ring-1 ring-line hover:ring-ink"}`}>
                      {localName(c, locale)}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </section>

        <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
          {["billboards", "digital-screens", "signage"].includes(category.slug) && (await hasOutdoor()) && (
            <Link href="/outdoor" className="mt-6 flex items-center gap-5 rounded-[24px] bg-cream p-5 hover:ring-1 hover:ring-ink sm:p-6" data-testid="outdoor-banner">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/outdoor/billboard.svg" alt="" className="hidden h-24 w-32 rounded-[14px] object-cover sm:block" />
              <span className="min-w-0 flex-1"><span className="block text-xl font-extrabold">{to("title")}</span><span className="block text-ink-soft">{to("sub")}</span></span>
              <span className="inline-flex h-11 shrink-0 items-center rounded-full bg-tunnel px-5 font-semibold text-paper">{to("openMap")}</span>
            </Link>
          )}
          {all.length > 1 && (
            <form method="get" className="mt-6 grid grid-cols-2 gap-3 rounded-[20px] bg-cream p-4 sm:grid-cols-3 lg:grid-cols-6 [&>*]:min-w-0" aria-label={tf("label")} data-testid="cat-filters">
              {attrs.map(([k, f]) => (
                <label key={k} className="grid gap-1 text-sm font-semibold">{f.label}
                  <select name={`o_${k}`} defaultValue={sp[`o_${k}`] ?? ""} className={field} data-facet={k}>
                    <option value="">{tf("any")}</option>
                    {[...f.choices.entries()].map(([v, c]) => <option key={v} value={v}>{c.label} ({c.ids.size})</option>)}
                  </select>
                </label>
              ))}
              <label className="grid gap-1 text-sm font-semibold">{tf("maxPrice")}
                <input name="max" type="number" min={1} inputMode="numeric" defaultValue={sp.max ?? ""} placeholder="₪" className={field} dir="ltr" data-testid="cat-max" />
              </label>
              <label className="grid gap-1 text-sm font-semibold">{tf("lead")}
                <select name="lead" defaultValue={sp.lead ?? ""} className={field} data-testid="cat-lead">
                  <option value="">{tf("any")}</option>
                  {[1, 3, 7, 14].map((d) => <option key={d} value={d}>{tf("upTo", { n: d })}</option>)}
                </select>
              </label>
              <label className="grid gap-1 text-sm font-semibold">{tf("sort")}
                <select name="sort" defaultValue={sort} className={field} data-testid="cat-sort">
                  {SORTS.map((s2) => <option key={s2} value={s2}>{tf(`sort_${s2}`)}</option>)}
                </select>
              </label>
              <div className="col-span-2 flex flex-wrap items-end gap-2 sm:col-span-3 lg:col-span-6">
                <button className="h-11 rounded-full bg-ink px-5 font-semibold text-paper">{tf("apply")}</button>
                {nFilters > 0 && <Link href={`/c/${category.slug}`} className="inline-flex h-11 items-center rounded-full px-4 font-semibold text-tunnel underline-offset-4 hover:underline">{tf("clear")}</Link>}
                <p className="ms-auto self-center text-sm text-ink-soft" role="status" data-testid="cat-count">{tf("count", { n: items.length, total: all.length })}</p>
              </div>
            </form>
          )}
          {items.length > 0 && <section className="mt-8"><ProductGrid items={items} locale={locale} /></section>}
          {items.length === 0 && all.length > 0 && (
            <p className="mt-8 rounded-[20px] bg-cream p-6 text-ink-soft" role="status">{tf("none")} <Link href={`/c/${category.slug}`} className="font-semibold text-tunnel underline-offset-4 hover:underline">{tf("clear")}</Link></p>
          )}

          {all.length === 0 && (
            <section className="mt-10 grid max-w-2xl gap-4 rounded-[24px] bg-cream p-8">
              <h2 className="text-2xl font-extrabold">{t("emptyTitle")}</h2>
              <p className="text-ink-soft">{t("emptyBody")}</p>
              <Link href="/sell" className={buttonClass("primary", "md", "justify-self-start")}>{t("emptyCta")}</Link>
            </section>
          )}

          <section className="mt-14 flex flex-wrap items-center justify-between gap-4 rounded-[20px] bg-cream p-6 sm:p-8">
            <div>
              <h2 className="text-xl font-bold">{tq("requestQuote")}</h2>
              <p className="mt-1 text-ink-soft">{tq("requestsIntro")}</p>
            </div>
            <Link href={`/request?category=${category.id}`} className={buttonClass("primary")}>{tq("newRfq")}</Link>
          </section>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
