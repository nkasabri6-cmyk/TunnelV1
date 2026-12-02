import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { OutdoorTabs } from "@/components/outdoor/vendor-tabs";
import { ProposalEditor, type EdItem } from "@/components/outdoor/proposal-editor";
import { SubmitButton } from "@/components/ui/submit-button";
import { declineProposal } from "@/lib/actions/outdoor";
import { hasOutdoor } from "@/lib/data/features";
import { shekel } from "@/lib/domain/pricing";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Item = { id: string; site_id: string; starts: string; ends: string; print: boolean; install: boolean; list_price: number; price: number; alternative: boolean; replaces_site_id: string | null; note: string | null; outdoor_sites: { code: string; city: string; address: string | null; name: string } | null };

export default async function ProposalPage({ params }: { params: Promise<{ locale: Locale; org: string; id: string }> }) {
  const { locale, org, id } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  if (!can("orders.manage") || !(await hasOutdoor()) || !/^[0-9a-f-]{36}$/.test(id)) notFound();
  const t = await getTranslations("outdoorBiz");
  const format = await getFormatter();
  const supabase = await createClient();
  const { data: p } = await supabase.from("outdoor_proposals").select("id, status, valid_until, vendor_note, order_id, outdoor_campaigns(name, note, budget)").eq("id", id).eq("vendor_org_id", ws.id).maybeSingle();
  if (!p) notFound();
  const [{ data: its }, { data: sites }] = await Promise.all([
    supabase.from("outdoor_proposal_items").select("*, outdoor_sites!outdoor_proposal_items_site_id_fkey(code, city, address, name)").eq("proposal_id", id).order("alternative").order("created_at"),
    supabase.from("outdoor_sites").select("id, code, city, address, price_week").eq("org_id", ws.id).eq("status", "active").order("city").order("code").limit(5000),
  ]);
  const items = (its ?? []) as unknown as Item[];
  const label = (i: Item) => `${i.outdoor_sites?.code} · ${i.outdoor_sites?.address ?? i.outdoor_sites?.name} · ${i.outdoor_sites?.city}`;
  const camp = p.outdoor_campaigns as unknown as { name: string; note: string | null; budget: number | null } | null;
  const open = p.status === "requested" || p.status === "sent";
  const ed: EdItem[] = items.map((i) => ({ site_id: i.site_id, label: label(i), starts: i.starts, ends: i.ends, print: i.print, install: i.install, list: i.list_price, price: i.price, alternative: i.alternative, replaces: i.replaces_site_id ?? undefined, note: i.note ?? undefined }));
  return (
    <div className="mx-auto max-w-4xl">
      <Link href={`/app/${ws.slug}/outdoor/proposals`} className="text-sm font-semibold text-ink-soft hover:text-ink">{t("tabProposals")}</Link>
      <h1 className="mb-4 mt-1 text-[clamp(1.6rem,4vw,2.2rem)] font-extrabold tracking-[-0.01em]">{camp?.name}</h1>
      <OutdoorTabs slug={ws.slug} active="/proposals" manage={can("catalog.manage")} orders />
      <div className="mb-5 rounded-[18px] bg-cream p-4 text-[0.95rem]">
        <p><span className="font-semibold">{t("status")}:</span> {t(`ps_${p.status}`)}{p.valid_until ? ` · ${t("validTill", { date: format.dateTime(new Date(`${p.valid_until}T00:00:00Z`), { dateStyle: "medium", timeZone: "UTC" }) })}` : ""}</p>
        {camp?.note && <p className="mt-1"><span className="font-semibold">{t("customerNote")}:</span> {camp.note}</p>}
        {camp?.budget ? <p className="mt-1"><span className="font-semibold">{t("budget")}:</span> {shekel(camp.budget, locale)}</p> : null}
        {p.order_id && <Link href={`/app/${ws.slug}/orders/${p.order_id}`} className="mt-2 inline-block font-semibold text-tunnel underline">{t("openOrder")}</Link>}
      </div>
      {open ? (
        <>
          <ProposalEditor proposal={p.id} initial={ed} validUntil={p.valid_until ?? undefined} note={p.vendor_note ?? undefined}
            sites={(sites ?? []).map((s) => ({ id: s.id, label: `${s.code} · ${s.address ?? ""} · ${s.city}`, price_week: s.price_week }))} />
          <form action={declineProposal} className="mt-8 flex flex-wrap items-end gap-2 border-t border-line pt-5">
            <input type="hidden" name="id" value={p.id} />
            <label className="grid flex-1 gap-1 text-sm font-semibold">{t("declineReason")}<input name="note" maxLength={2000} className="h-11 rounded-[12px] border border-line px-3 font-normal" /></label>
            <SubmitButton variant="quiet">{t("declineProposal")}</SubmitButton>
          </form>
        </>
      ) : (
        <ul className="grid gap-2">{items.map((i) => <li key={i.id} className="flex justify-between rounded-[14px] p-3 ring-1 ring-line"><span>{i.alternative ? `${t("alternative")} · ` : ""}{label(i)}</span><span className="font-semibold">{shekel(i.price, locale)}</span></li>)}</ul>
      )}
    </div>
  );
}
