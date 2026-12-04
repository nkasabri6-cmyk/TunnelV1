import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { buttonClass } from "@/components/ui/button";
import { vendor as getPublicVendor } from "@/lib/data/store";
import { hasOperations } from "@/lib/data/features";
import { shekel } from "@/lib/domain/pricing";
import { createClient } from "@/lib/supabase/server";

type Kit = { headline: string | null; about: string | null; audience: { network: string; handle: string; followers: number; avg_views: number | null; engagement: number | null }[]; rates: { deliverable: string; price: number }[]; topics: string[]; brands: string[] };

export async function generateMetadata({ params }: { params: Promise<{ vendor: string }> }): Promise<Metadata> {
  const v = await getPublicVendor((await params).vendor);
  return v ? { title: `${v.name} — Media Kit` } : {};
}

/** Public media kit of an influencer / creator business. Audience numbers are self-reported and say so. */
export default async function KitPage({ params }: { params: Promise<{ locale: Locale; vendor: string }> }) {
  const { locale, vendor } = await params;
  setRequestLocale(locale);
  if (!(await hasOperations())) notFound();
  const v = await getPublicVendor(vendor);
  if (!v) notFound();
  const supabase = await createClient();
  const { data } = await supabase.from("media_kits").select("headline, about, audience, rates, topics, brands").eq("org_id", v.id).eq("published", true).maybeSingle();
  if (!data) notFound();
  const k = data as Kit;
  const t = await getTranslations("ops");
  const total = k.audience.reduce((a, x) => a + x.followers, 0);
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-[1000px] px-5 pb-24 pt-10 sm:px-8">
        <p className="tn-label text-sm font-semibold text-tunnel">Media Kit</p>
        <h1 className="mt-2 text-[clamp(2.2rem,6vw,3.6rem)] font-extrabold leading-tight">{v.name}</h1>
        {k.headline && <p className="mt-2 text-xl text-ink-soft">{k.headline}</p>}
        {k.about && <p className="mt-6 max-w-[65ch] whitespace-pre-line text-lg leading-relaxed">{k.about}</p>}
        {k.audience.length > 0 && (
          <section className="mt-10" aria-labelledby="aud">
            <h2 id="aud" className="text-xl font-extrabold">{t("audience")} · <span className="tn-num">{total.toLocaleString(locale)}</span></h2>
            <ul className="mt-4 grid gap-3 sm:grid-cols-3" data-testid="kit-audience">
              {k.audience.map((a, i) => (
                <li key={i} className="rounded-[20px] bg-sky/40 p-5">
                  <p className="text-sm font-semibold capitalize">{a.network} · <span dir="ltr">@{a.handle}</span></p>
                  <p className="tn-num mt-2 text-3xl font-extrabold text-cassis">{a.followers.toLocaleString(locale)}</p>
                  <p className="text-sm text-ink-soft">{t("followers")}{a.avg_views != null ? ` · ${t("avgViews")}: ${a.avg_views.toLocaleString(locale)}` : ""}{a.engagement != null ? ` · ${a.engagement}%` : ""}</p>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-ink-soft">{t("selfReported")}</p>
          </section>
        )}
        {k.topics.length > 0 && <section className="mt-10"><h2 className="text-xl font-extrabold">{t("topicsTitle")}</h2><ul className="mt-3 flex flex-wrap gap-2">{k.topics.map((x) => <li key={x} className="rounded-full bg-mist px-3 py-1">{x}</li>)}</ul></section>}
        {k.brands.length > 0 && <section className="mt-10"><h2 className="text-xl font-extrabold">{t("brandsTitle")}</h2><p className="mt-2 text-lg">{k.brands.join(" · ")}</p></section>}
        {k.rates.length > 0 && (
          <section className="mt-10"><h2 className="text-xl font-extrabold">{t("rates")}</h2>
            <ul className="mt-3 divide-y divide-line rounded-[20px] ring-1 ring-line" data-testid="kit-rates">{k.rates.map((r, i) => <li key={i} className="flex justify-between gap-3 px-5 py-3"><span>{r.deliverable}</span><b dir="ltr">{shekel(r.price, locale)}</b></li>)}</ul></section>
        )}
        <Link href={`/request?${new URLSearchParams({ vendor: v.id })}`} className={`${buttonClass("primary", "lg")} mt-10`}>{t("workWith")}</Link>
      </main>
    </>
  );
}
