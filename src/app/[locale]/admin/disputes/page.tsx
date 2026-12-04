import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { PayForm } from "@/components/payments/pay-form";
import { TextArea, TextField } from "@/components/ui/field";
import { resolveDispute } from "@/lib/actions/payments";
import { hasDisputes } from "@/lib/data/features";
import { shekel } from "@/lib/domain/pricing";
import { requireStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Row = { id: string; order_id: string; buyer_org_id: string; vendor_org_id: string; reason: string; details: string; amount_requested: number; status: string;
  vendor_reply: string | null; resolution_note: string | null; created_at: string; orders: { number: string } | null };

/** TUNNEL finance: decide disputes. A refund goes through the normal refund path; a rejection needs a written reason. */
export default async function Disputes({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireStaff(locale, ["admin", "finance"]);
  if (!(await hasDisputes())) notFound();
  const [t, format] = await Promise.all([getTranslations("pay"), getFormatter()]);
  const supabase = await createClient();
  const { data } = await supabase.from("payment_disputes").select("*, orders(number)").order("created_at", { ascending: false }).limit(200);
  const rows = (data ?? []) as unknown as Row[];
  const ids = [...new Set(rows.flatMap((r) => [r.buyer_org_id, r.vendor_org_id]))];
  const { data: names } = ids.length ? await supabase.rpc("org_display_names", { p_ids: ids }) : { data: [] };
  const name = new Map(((names ?? []) as { id: string; name: string }[]).map((n) => [n.id, n.name]));
  const active = rows.filter((r) => ["open", "vendor_replied", "escalated"].includes(r.status)).sort((a, b) => Number(b.status === "escalated") - Number(a.status === "escalated"));
  const closed = rows.filter((r) => !active.includes(r)).slice(0, 30);
  const card = (r: Row, decide: boolean) => (
    <li key={r.id} className="grid gap-2 rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line" data-dispute={r.orders?.number}>
      <p className="flex flex-wrap items-center gap-2"><b dir="ltr">{r.orders?.number}</b><span className="text-ink-soft">{name.get(r.buyer_org_id)} → {name.get(r.vendor_org_id)}</span>
        <span className="rounded-full bg-mist px-2.5 py-0.5 text-xs font-semibold">{t(`ds_${r.status}`)}</span><span className="ms-auto font-bold" dir="ltr">{shekel(r.amount_requested, locale)}</span></p>
      <p className="text-sm"><b>{t(`dr_${r.reason}`)}:</b> {r.details}</p>
      {r.vendor_reply && <p className="border-s-[3px] border-tunnel ps-3 text-sm"><b>{t("vendorReply")}:</b> {r.vendor_reply}</p>}
      {r.resolution_note && <p className="border-s-[3px] border-ink ps-3 text-sm"><b>{t("decision")}:</b> {r.resolution_note}</p>}
      <p className="text-xs text-ink-soft">{format.dateTime(new Date(r.created_at), { dateStyle: "medium", timeStyle: "short" })}</p>
      {decide && (
        <PayForm action={resolveDispute} submit={t("resolve")} variant="primary" className="mt-2 grid gap-2 md:grid-cols-[minmax(0,1fr)_12rem] md:items-end" testId="resolve">
          <input type="hidden" name="dispute" value={r.id} />
          <TextArea name="note" label={t("resolveNote")} required minLength={5} maxLength={2000} rows={2} />
          <TextField name="refund" type="number" step="0.01" min="0.01" max={r.amount_requested / 100} label={t("resolveRefund")} />
        </PayForm>
      )}
    </li>
  );
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="display text-5xl text-tunnel">{t("adminDisputes")}</h1>
      <p className="mt-2 max-w-[65ch] text-ink-soft">{t("adminDisputesSub")}</p>
      {active.length === 0 ? <p className="mt-8 text-ink-soft">{t("noDisputes")}</p> : <ul className="mt-6 grid gap-3" data-testid="active-disputes">{active.map((r) => card(r, true))}</ul>}
      {closed.length > 0 && (<><h2 className="mt-10 text-xl font-extrabold">{t("closedDisputes")}</h2><ul className="mt-3 grid gap-3">{closed.map((r) => card(r, false))}</ul></>)}
    </div>
  );
}
