import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { OutdoorTabs } from "@/components/outdoor/vendor-tabs";
import { hasOutdoor } from "@/lib/data/features";
import { shekel } from "@/lib/domain/pricing";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Row = { id: string; status: string; valid_until: string | null; created_at: string; outdoor_campaigns: { name: string; starts: string; ends: string } | null; outdoor_proposal_items: { price: number; alternative: boolean }[] };

/** Proposal requests from customers: answer with prices and alternatives. */
export default async function Proposals({ params }: { params: Promise<{ locale: Locale; org: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  if (!can("orders.manage") || !(await hasOutdoor())) notFound();
  const t = await getTranslations("outdoorBiz");
  const format = await getFormatter();
  const supabase = await createClient();
  const { data, error } = await supabase.from("outdoor_proposals").select("id, status, valid_until, created_at, outdoor_campaigns(name, starts, ends), outdoor_proposal_items(price, alternative)").eq("vendor_org_id", ws.id).order("created_at", { ascending: false }).limit(200);
  if (error) notFound();
  const rows = (data ?? []) as unknown as Row[];
  const today = new Date().toISOString().slice(0, 10);
  const st = (r: Row) => (r.status === "sent" && r.valid_until && r.valid_until < today ? "expired" : r.status);
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="mb-4 text-[clamp(1.8rem,4vw,2.4rem)] font-extrabold tracking-[-0.01em]">{t("tabProposals")}</h1>
      <OutdoorTabs slug={ws.slug} active="/proposals" manage={can("catalog.manage")} orders />
      {rows.length === 0 ? <p className="rounded-[18px] bg-cream p-5 text-ink-soft">{t("noProposals")}</p> : (
        <ul className="grid gap-2">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/app/${ws.slug}/outdoor/proposals/${r.id}`} className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] bg-paper p-4 ring-1 ring-line hover:ring-ink" data-testid="proposal-row">
                <span className="min-w-0"><span className="block font-bold">{r.outdoor_campaigns?.name}</span>
                  <span className="text-sm text-ink-soft">{t("sitesCount", { n: r.outdoor_proposal_items.filter((i) => !i.alternative).length })} · {format.dateTime(new Date(r.created_at), { dateStyle: "medium" })}</span></span>
                <span className="flex items-center gap-3"><span className="font-semibold">{shekel(r.outdoor_proposal_items.filter((i) => !i.alternative).reduce((a, i) => a + i.price, 0), locale)}</span>
                  <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${st(r) === "requested" ? "bg-tunnel-tint text-tunnel" : st(r) === "accepted" ? "bg-ok/10 text-ok" : "bg-mist"}`}>{t(`ps_${st(r)}`)}</span></span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
