import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { CompareView } from "@/components/outdoor/compare-view";
import { hasOutdoor } from "@/lib/data/features";
import { getPublicRules, getPublicSites, getSiteTypes } from "@/lib/data/outdoor";
import { addDays, isoDay } from "@/lib/domain/outdoor";

export const metadata: Metadata = { robots: { index: false } };

export default async function ComparePage({ params, searchParams }: { params: Promise<{ locale: Locale }>; searchParams: Promise<{ from?: string; to?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!(await hasOutdoor())) notFound();
  const t = await getTranslations("outdoor");
  const sp = await searchParams;
  const ok = (x?: string) => !!x && /^\d{4}-\d{2}-\d{2}$/.test(x);
  const today = isoDay(new Date());
  const from = ok(sp.from) && sp.from! >= today ? sp.from! : addDays(today, 14);
  const to = ok(sp.to) && sp.to! >= from ? sp.to! : addDays(from, 27);
  const [sites, types, rules] = await Promise.all([getPublicSites(), getSiteTypes(), getPublicRules()]);
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-[1240px] px-4 pb-24 pt-8 sm:px-8">
        <Link href="/outdoor" className="text-sm font-semibold text-ink-soft hover:text-ink">{t("title")}</Link>
        <h1 className="mb-1 mt-1 text-[clamp(1.8rem,5vw,2.4rem)] font-extrabold leading-tight tracking-[-0.01em]">{t("compareTitle")}</h1>
        <p className="mb-6 text-ink-soft">{t("compareFor", { from, to })}</p>
        <CompareView sites={sites} types={types} rules={rules} from={from} to={to} />
      </main>
    </>
  );
}
