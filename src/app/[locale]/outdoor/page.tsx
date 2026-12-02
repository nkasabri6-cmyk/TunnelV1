import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { OutdoorExplorer } from "@/components/outdoor/explorer";
import { hasOutdoor } from "@/lib/data/features";
import { getPublicRules, getPublicSites, getSiteTypes } from "@/lib/data/outdoor";

type P = { params: Promise<{ locale: Locale }>; searchParams: Promise<{ city?: string; type?: string }> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "outdoor" });
  return { title: t("title"), description: t("sub") };
}

/** TUNNEL Outdoor for customers: every bookable billboard and screen in Israel, on one map. */
export default async function OutdoorPage({ params, searchParams }: P) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!(await hasOutdoor())) notFound();
  const sp = await searchParams;
  const [sites, types, rules] = await Promise.all([getPublicSites(), getSiteTypes(), getPublicRules()]);
  const t = await getTranslations("outdoor");
  const cities = new Set(sites.map((s) => s.city)).size;
  const companies = new Set(sites.map((s) => s.org_id)).size;
  return (
    <>
      <SiteHeader />
      <main id="main">
        <div className="mx-auto max-w-[1480px] px-4 pb-2 pt-6 sm:px-6">
          <h1 className="text-[clamp(1.9rem,4.5vw,2.8rem)] font-extrabold leading-tight tracking-[-0.02em]">{t("title")}</h1>
          <p className="mt-1 max-w-[60ch] text-ink-soft">{t("subStats", { sites: sites.length, cities, companies })}</p>
        </div>
        <OutdoorExplorer sites={sites} types={types} rules={rules} initial={{ city: sp.city ?? "", type: sp.type ?? "" }} />
      </main>
    </>
  );
}
