import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";
import { OfferingList } from "@/components/store/offering-list";
import { listings, vendor } from "@/lib/data/store";
import { ContactForm } from "@/components/social/forms";
import { FavoriteButton } from "@/components/feed/feed";
import { Stars } from "@/components/social/stars";
import { buttonClass } from "@/components/ui/button";
import { getMyWorkspaces, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { portfolioUrl, type PortfolioItem } from "@/lib/data/portfolio";

type Review = { id: string; rating: number; body: string | null; vendor_reply: string | null; created_at: string };

type P = { params: Promise<{ locale: Locale; vendor: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const v = await vendor((await params).vendor);
  return v ? { title: v.name, description: v.page?.tagline ?? undefined } : {};
}

export default async function VendorPage({ params }: P) {
  const { locale, vendor: slug } = await params;
  setRequestLocale(locale);
  const v = await vendor(slug);
  if (!v) notFound();
  const items = await listings({ vendor: v.id });
  const t = await getTranslations("store");
  const tb = await getTranslations("businessTypes");
  const ts = await getTranslations("social");
  const format = await getFormatter();
  const supabase = await createClient();
  const tp = await getTranslations("portfolio");
  const [{ data: rating }, { data: rv }, user, { data: pf }] = await Promise.all([
    supabase.rpc("vendor_rating", { p_org: v.id }),
    supabase.from("reviews").select("id,rating,body,vendor_reply,created_at").eq("vendor_org_id", v.id).eq("hidden", false).order("created_at", { ascending: false }).limit(20),
    getUser(),
    supabase.from("portfolio_items").select("*").eq("org_id", v.id).eq("published", true).order("sort").order("created_at", { ascending: false }).limit(24),
  ]);
  const work = (pf ?? []) as PortfolioItem[];
  const { data: favRow } = user ? await supabase.from("favorites").select("org_id").eq("user_id", user.id).eq("org_id", v.id).maybeSingle() : { data: null };
  const score = ((rating ?? []) as { avg: number | null; count: number }[])[0];
  const reviews = (rv ?? []) as Review[];
  const mine = user ? (await getMyWorkspaces()).filter((w) => w.id !== v.id).map((w) => ({ id: w.id, name: w.name })) : [];
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-[1240px] px-5 pb-24 sm:px-8">
        <header className="mt-8 border-b-2 border-ink pb-8">
          <p className="text-ink-soft">{v.business_types.filter((b) => b !== "customer").map((b) => tb(b)).join(" · ")}</p>
          <div className="mt-2 flex items-start justify-between gap-4">
            <h1 className="display text-[clamp(2.8rem,7vw,5.5rem)] text-tunnel">{v.name}</h1>
            <div className="mt-2 shrink-0"><FavoriteButton org={v.id} on={!!favRow} back={`/v/${v.slug}`} /></div>
          </div>
          {v.page?.tagline && <p className="mt-3 text-xl">{v.page.tagline}</p>}
          {score && score.count > 0 && (
            <a href="#reviews" className="mt-4 inline-flex items-center gap-3 hover:underline">
              <Stars value={Number(score.avg)} label={ts("stars", { n: Number(score.avg) })} />
              <span className="font-bold tabular-nums">{Number(score.avg).toFixed(1)}</span>
              <span className="text-ink-soft">{ts("reviewsCount", { count: Number(score.count) })}</span>
            </a>
          )}
        </header>
        <div className="mt-10 grid gap-12 lg:grid-cols-[2fr_1fr]">
          <section aria-labelledby="offer">
            <h2 id="offer" className="mb-4 text-2xl font-extrabold">{t("offerings")}</h2>
            {items.length ? <OfferingList items={items} locale={locale} showVendor={false} /> : <p className="text-ink-soft">{t("noOfferings")}</p>}
            {work.length > 0 && (
              <section aria-labelledby="work" className="mt-14">
                <h2 id="work" className="text-2xl font-extrabold">{tp("title")}</h2>
                <ul className="mt-4 grid gap-6 sm:grid-cols-2">
                  {work.map((w) => (
                    <li key={w.id}>
                      <figure>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={portfolioUrl(w.images[0])} alt={w.title} loading="lazy" className="aspect-[4/3] w-full rounded-[var(--radius-panel)] object-cover ring-1 ring-line" />
                        {w.images.length > 1 && (
                          <div className="mt-2 flex gap-2 overflow-x-auto">
                            {w.images.slice(1, 6).map((im, i) => (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img key={im} src={portfolioUrl(im)} alt={tp("imageN", { n: i + 2 })} loading="lazy" className="size-16 shrink-0 rounded-[var(--radius-field)] object-cover ring-1 ring-line" />
                            ))}
                          </div>
                        )}
                        <figcaption className="mt-2">
                          <span className="font-bold">{w.title}</span>
                          {(w.client_name || w.year) && <span className="text-sm text-ink-soft"> · {[w.client_name, w.year].filter(Boolean).join(" · ")}</span>}
                          {w.description && <p className="mt-1 text-[0.95rem] text-ink-soft">{w.description}</p>}
                        </figcaption>
                      </figure>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section id="reviews" aria-labelledby="reviews-h" className="mt-14 scroll-mt-24">
              <h2 id="reviews-h" className="text-2xl font-extrabold">{ts("reviews")}</h2>
              {reviews.length === 0 ? <p className="mt-3 text-ink-soft">{ts("noReviews")}</p> : (
                <ul className="mt-4 divide-y divide-line border-y border-line">
                  {reviews.map((r) => (
                    <li key={r.id} className="py-5">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <Stars value={r.rating} label={ts("stars", { n: r.rating })} size="text-lg" />
                        <span className="text-sm text-ink-soft">{format.dateTime(new Date(r.created_at), { dateStyle: "medium" })} · {ts("verified")}</span>
                      </div>
                      {r.body && <p className="mt-2 max-w-[70ch] whitespace-pre-line">{r.body}</p>}
                      {r.vendor_reply && <p className="mt-3 max-w-[70ch] border-s-2 border-tunnel ps-4 text-[0.95rem]"><span className="font-semibold">{ts("vendorReply")}:</span> {r.vendor_reply}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </section>
          <aside className="grid content-start gap-6">
            <section aria-labelledby="contact" className="rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line">
              <h2 id="contact" className="text-lg font-bold">{ts("contactTitle", { name: v.name })}</h2>
              <div className="mt-3">
                {!user ? <Link href={`/login?next=${encodeURIComponent(`/v/${v.slug}`)}`} className={buttonClass("primary")}>{ts("contactLogin")}</Link>
                  : mine.length === 0 ? <p className="text-ink-soft">{ts("contactNoWorkspace")} <Link href="/app/new" className="font-semibold text-tunnel underline">{ts("createWorkspace")}</Link></p>
                  : <ContactForm to={v.id} name={v.name} workspaces={mine} />}
              </div>
            </section>
            {v.page?.about && (<section><h2 className="text-lg font-bold">{t("about")}</h2><p className="mt-2 whitespace-pre-line text-ink-soft">{v.page.about}</p></section>)}
            {(v.page?.service_areas?.length ?? 0) > 0 && (<section><h2 className="text-lg font-bold">{t("areas")}</h2><p className="mt-2 text-ink-soft">{v.page!.service_areas.join(" · ")}</p></section>)}
            {v.page?.website && (<a href={v.page.website} rel="noopener noreferrer nofollow" target="_blank" className="font-semibold text-tunnel underline underline-offset-4" dir="ltr">{v.page.website.replace(/^https?:\/\//, "")}</a>)}
            <p className="text-sm text-ink-soft">{v.vat_exempt ? t("exemptNote") : t("vatNote")}</p>
          </aside>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
