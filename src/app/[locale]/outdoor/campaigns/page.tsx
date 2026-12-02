import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { shekel } from "@/lib/domain/pricing";

export default async function MyCampaigns({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireProfile(locale, "/outdoor/campaigns");
  const t = await getTranslations("outdoor");
  const format = await getFormatter();
  const supabase = await createClient();
  const { data } = await supabase.from("outdoor_campaigns").select("id, name, starts, ends, created_at, orders(total, status)").order("created_at", { ascending: false }).limit(100);
  const rows = (data ?? []) as { id: string; name: string; starts: string; ends: string; orders: { total: number; status: string }[] }[];
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-[960px] px-4 pb-24 pt-8 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h1 className="text-[clamp(1.8rem,5vw,2.4rem)] font-extrabold leading-tight tracking-[-0.01em]">{t("myCampaigns")}</h1>
          <Link href="/outdoor" className="inline-flex h-11 items-center rounded-full bg-tunnel px-5 font-semibold text-paper">{t("newCampaign")}</Link>
        </div>
        {rows.length === 0 ? <p className="mt-6 rounded-[20px] bg-cream p-6 text-ink-soft">{t("noCampaigns")}</p> : (
          <ul className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-3">
            {rows.map((c) => {
              const live = c.orders.filter((o) => !["declined", "cancelled"].includes(o.status));
              return (
                <li key={c.id}>
                  <Link href={`/outdoor/campaigns/${c.id}`} className="flex items-center justify-between gap-4 rounded-[18px] p-4 ring-1 ring-line hover:ring-ink">
                    <span className="min-w-0 flex-1"><span className="block truncate font-bold">{c.name}</span>
                      <span className="block text-sm text-ink-soft">{format.dateTime(new Date(`${c.starts}T00:00:00Z`), { day: "numeric", month: "short", timeZone: "UTC" })} — {format.dateTime(new Date(`${c.ends}T00:00:00Z`), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })} · {t("companiesN", { n: c.orders.length })}</span></span>
                    <span className="shrink-0 font-bold">{shekel(live.reduce((a, o) => a + o.total, 0), locale)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </>
  );
}
