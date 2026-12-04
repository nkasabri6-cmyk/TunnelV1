import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClass } from "@/components/ui/button";
import { shekel } from "@/lib/domain/pricing";
import { hasCampaigns } from "@/lib/data/features";
import { getMyWorkspaces, requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { robots: { index: false } };

export default async function Campaigns({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireProfile(locale, "/campaigns");
  if (!(await hasCampaigns())) notFound();
  const [t, format] = await Promise.all([getTranslations("campaigns"), getFormatter()]);
  const ws = await getMyWorkspaces();
  const supabase = await createClient();
  const { data } = ws.length ? await supabase.from("buyer_campaigns").select("id, name, status, budget, starts_on, ends_on, created_at, campaign_lines(id, order_id, quote_request_id)")
    .in("buyer_org_id", ws.map((w) => w.id)).order("created_at", { ascending: false }) : { data: [] };
  const rows = (data ?? []) as { id: string; name: string; status: string; budget: number | null; starts_on: string | null; ends_on: string | null; campaign_lines: { id: string; order_id: string | null; quote_request_id: string | null }[] }[];
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-[1000px] px-5 pt-8 pb-24 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div><h1 className="text-[clamp(1.8rem,5vw,2.4rem)] font-extrabold">{t("title")}</h1><p className="mt-1 max-w-[60ch] text-ink-soft">{t("sub")}</p></div>
          <Link href="/campaigns/new" className={buttonClass("primary")}>{t("new")}</Link>
        </div>
        {rows.length === 0 ? <div className="mt-8"><EmptyState title={t("empty")} body={t("emptyBody")} action={<Link href="/campaigns/new" className={buttonClass("primary")}>{t("new")}</Link>} /></div> : (
          <ul className="mt-8 grid gap-3" data-testid="campaigns">
            {rows.map((c) => {
              const done = c.campaign_lines.filter((l) => l.order_id).length;
              return (
                <li key={c.id}>
                  <Link href={`/campaigns/${c.id}`} className="grid gap-2 rounded-[20px] p-5 ring-1 ring-line hover:ring-ink sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                    <span className="min-w-0"><span className="block text-lg font-bold">{c.name}</span>
                      <span className="text-sm text-ink-soft">{t(`st_${c.status}`)}{c.starts_on ? ` · ${format.dateTime(new Date(c.starts_on), { dateStyle: "medium" })}` : ""}{c.budget ? ` · ${shekel(c.budget, locale)}` : ""}</span></span>
                    <span className="flex items-center gap-2 text-sm"><span className="h-2 w-28 overflow-hidden rounded-full bg-mist"><span className="block h-full bg-tunnel" style={{ width: `${c.campaign_lines.length ? (done / c.campaign_lines.length) * 100 : 0}%` }} /></span>{done}/{c.campaign_lines.length}</span>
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
