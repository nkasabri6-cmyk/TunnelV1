import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { CometArc } from "@/components/brand/comet-arc";
import { VendorCard, type VendorCardData } from "@/components/feed/feed";
import { SiteFooter } from "@/components/site/footer";
import { SiteHeader } from "@/components/site/header";
import { ProductGrid } from "@/components/store/product-grid";
import { buttonClass } from "@/components/ui/button";
import { getCategoryTree } from "@/lib/data/catalog";
import { listings } from "@/lib/data/store";
import { localName } from "@/lib/domain/localized";
import { categoryArt } from "@/lib/media";
import { hasSiteContent, pick, type LandingPage } from "@/lib/site-content";
import { createClient } from "@/lib/supabase/server";

async function load(slug: string) {
  if (!/^[a-z0-9-]{1,60}$/.test(slug) || !(await hasSiteContent())) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("landing_pages").select("*").eq("slug", slug).maybeSingle();
  return data as LandingPage | null;
}

export async function generateMetadata({ params }: { params: Promise<{ locale: Locale; slug: string }> }): Promise<Metadata> {
  const { locale, slug } = await params;
  const p = await load(slug);
  return p ? { title: `${pick(p.title, locale)} · TUNNEL`, description: pick(p.intro, locale).slice(0, 160) || undefined } : {};
}

const HERO = { cassis: "bg-[#351E28] text-[#D7EFFF]", blue: "bg-[#D7EFFF] text-[#351E28]", cream: "bg-cream text-ink" } as const;

/** A landing page TUNNEL publishes from Super Admin: per solution, per business type or for a promotion. */
export default async function Landing({ params }: { params: Promise<{ locale: Locale; slug: string }> }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const p = await load(slug);
  if (!p) notFound();
  const t = await getTranslations("landing");
  const tree = await getCategoryTree();
  const flat = tree.flatMap((c) => [c, ...c.children]);
  const supabase = await createClient();
  const blocks = await Promise.all(p.sections.map(async (s) => {
    if (s.type === "businesses") {
      const { data: ids } = await supabase.rpc("landing_businesses", { p_types: s.items, p_limit: 8 });
      const { data: cards } = (ids as string[] | null)?.length ? await supabase.rpc("vendor_cards", { p_ids: ids }) : { data: [] };
      return { s, cards: (cards ?? []) as VendorCardData[] };
    }
    if (s.type === "services") {
      const lists = await Promise.all(s.items.slice(0, 4).map((c) => listings({ category: c, limit: 8 }).catch(() => [])));
      return { s, items: lists.flat().slice(0, 12) };
    }
    if (s.type === "deals") {
      const { data } = await supabase.from("promotions").select("id,org_id,title").limit(12);
      const orgs = [...new Set((data ?? []).map((d) => d.org_id as string))];
      const { data: cards } = orgs.length ? await supabase.rpc("vendor_cards", { p_ids: orgs }) : { data: [] };
      return { s, cards: (cards ?? []) as VendorCardData[] };
    }
    return { s };
  }));
  const heroCta = p.kind === "business_type" ? { href: "/sell", label: t("ctaSell") } : { href: "/request", label: t("ctaRequest") };
  return (
    <>
      <SiteHeader />
      <main id="main" data-testid="landing" data-slug={p.slug}>
        <section className={`relative overflow-hidden ${HERO[p.tone]}`}>
          <CometArc className="pointer-events-none absolute inset-x-0 bottom-0 h-40 w-full opacity-20" />
          <div className="relative mx-auto max-w-[1100px] px-5 pb-20 pt-14 sm:px-8 sm:pt-20">
            <p className="text-sm font-bold opacity-80">{t(`kind_${p.kind}`)}</p>
            <h1 className="mt-3 max-w-[18ch] text-[clamp(2.2rem,6.5vw,4rem)] font-extrabold leading-[1.03] tracking-[-0.02em] [overflow-wrap:anywhere]" dir="auto">{pick(p.title, locale)}</h1>
            {pick(p.intro, locale) && <p className="mt-5 max-w-[56ch] text-lg opacity-90" dir="auto">{pick(p.intro, locale)}</p>}
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href={heroCta.href} className={`inline-flex h-12 items-center rounded-full px-6 font-bold ${p.tone === "cassis" ? "bg-[#D7EFFF] text-[#351E28]" : "bg-[#351E28] text-[#D7EFFF]"}`}>{heroCta.label}</Link>
              <Link href="/search" className="inline-flex h-12 items-center rounded-full px-6 font-bold ring-2 ring-current">{t("browse")}</Link>
            </div>
          </div>
        </section>

        <div className="mx-auto grid max-w-[1240px] grid-cols-1 gap-14 px-5 py-14 sm:px-8 [&>*]:min-w-0">
          {blocks.map((b, i) => {
            const s = b.s;
            if (s.type === "text") return (
              <section key={i} className="mx-auto w-full max-w-[68ch]"><p className="whitespace-pre-line text-[1.12rem] leading-relaxed" dir="auto">{pick(s.body, locale)}</p></section>
            );
            if (s.type === "categories") {
              const cats = s.items.map((id) => flat.find((c) => c.id === id)).filter(Boolean) as typeof flat;
              return (
                <section key={i} aria-label={t("categories")}>
                  <h2 className="text-2xl font-extrabold">{t("categories")}</h2>
                  <ul className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
                    {cats.map((c) => (
                      <li key={c.id}><Link href={`/c/${c.slug}`} className="group block text-center">
                        <span className="block overflow-hidden rounded-[18px] bg-cream">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={categoryArt((tree.find((x) => x.children.some((y) => y.id === c.id)) ?? c).slug)} alt="" loading="lazy" className="aspect-square w-full object-contain p-2 transition-transform duration-500 group-hover:scale-[1.05]" />
                        </span>
                        <span className="mt-2 block font-semibold">{localName(c, locale)}</span>
                      </Link></li>
                    ))}
                  </ul>
                </section>
              );
            }
            if ((s.type === "businesses" || s.type === "deals") && "cards" in b) return (
              <section key={i} aria-label={t(s.type === "deals" ? "deals" : "businesses")}>
                <h2 className="text-2xl font-extrabold">{t(s.type === "deals" ? "deals" : "businesses")}</h2>
                {b.cards!.length === 0 ? <p className="mt-3 text-ink-soft">{t("noneYet")}</p> : (
                  <ul className="-mx-5 mt-5 flex snap-x gap-4 overflow-x-auto px-5 pb-2 sm:mx-0 sm:px-0">{b.cards!.map((v) => <VendorCard key={v.id} v={v} />)}</ul>
                )}
              </section>
            );
            if (s.type === "services" && "items" in b) return (
              <section key={i} aria-label={t("services")}>
                <h2 className="text-2xl font-extrabold">{t("services")}</h2>
                {b.items!.length === 0 ? <p className="mt-3 text-ink-soft">{t("noneYet")}</p> : <div className="mt-5"><ProductGrid items={b.items!} locale={locale} /></div>}
              </section>
            );
            return null;
          })}
          <section className="rounded-[28px] bg-[#351E28] px-6 py-10 text-center text-[#D7EFFF] sm:px-10">
            <h2 className="text-[clamp(1.5rem,4vw,2.2rem)] font-extrabold">{t("closingTitle")}</h2>
            <p className="mx-auto mt-2 max-w-[50ch] opacity-90">{t("closingBody")}</p>
            <Link href={heroCta.href} className={`${buttonClass("primary")} mt-6 !bg-[#D7EFFF] !text-[#351E28]`}>{heroCta.label}</Link>
          </section>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
