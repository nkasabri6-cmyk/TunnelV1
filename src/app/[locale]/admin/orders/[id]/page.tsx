import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { SAForm } from "@/components/admin/sa-form";
import { OrderTimeline } from "@/components/orders/timeline";
import { TextField } from "@/components/ui/field";
import { logAccess } from "@/lib/actions/super-admin";
import { hasSuperAdmin } from "@/lib/data/features";
import { shekel } from "@/lib/domain/pricing";
import { requireStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

/** One order seen by staff: items, brief, files list and history — after a logged reason. */
export default async function AdminOrder({ params }: { params: Promise<{ locale: Locale; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  await requireStaff(locale, ["admin", "support", "finance"]);
  if (!(await hasSuperAdmin()) || !/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [t, to, format] = await Promise.all([getTranslations("sadmin"), getTranslations("orders"), getFormatter()]);
  const supabase = await createClient();
  const { data: o } = await supabase.from("orders").select("id,number,status,total,subtotal,vat,commission,created_at,buyer_org_id,vendor_org_id,fulfillment,buyer_note").eq("id", id).maybeSingle();
  if (!o) notFound();
  const { data: recent } = await supabase.rpc("staff_recent_access", { p_entity: "order", p_id: id });
  if (!recent) {
    return (
      <div className="mx-auto max-w-xl">
        <h1 className="display text-4xl" dir="ltr">{o.number}</h1>
        <p className="mt-3 text-ink-soft">{t("accessGate")}</p>
        <SAForm action={logAccess} submit={t("openWithReason")} className="mt-6 grid gap-3" testId="access-gate">
          <input type="hidden" name="entity" value="order" /><input type="hidden" name="id" value={id} /><input type="hidden" name="org" value={o.vendor_org_id} />
          <TextField name="reason" label={t("accessReason")} required minLength={5} maxLength={300} />
        </SAForm>
      </div>
    );
  }
  const [{ data: items }, { data: events }, { data: names }] = await Promise.all([
    supabase.from("order_items").select("id,title,price,brief").eq("order_id", id),
    supabase.from("order_events").select("id,to_status,note,created_at").eq("order_id", id).order("created_at"),
    supabase.rpc("org_display_names", { p_ids: [o.buyer_org_id, o.vendor_org_id] }),
  ]);
  const name = new Map(((names ?? []) as { id: string; name: string }[]).map((n) => [n.id, n.name]));
  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/admin/orders" className="text-sm font-semibold text-tunnel hover:underline">{t("backToOrders")}</Link>
      <h1 className="display mt-3 text-5xl" dir="ltr">{o.number}</h1>
      <p className="mt-2 text-ink-soft">{name.get(o.vendor_org_id)} ← {name.get(o.buyer_org_id)} · {to(`status_${o.status}`)} · {format.dateTime(new Date(o.created_at), { dateStyle: "medium" })}</p>
      <p className="mt-1 text-sm text-ink-soft" data-testid="access-logged">{t("accessLogged", { date: format.dateTime(new Date(recent as string), { timeStyle: "short" }) })}</p>
      <div className="mt-8 grid gap-10 lg:grid-cols-[1.3fr_1fr] [&>*]:min-w-0">
        <section>
          <h2 className="text-xl font-extrabold">{to("items")}</h2>
          <ul className="mt-3 divide-y divide-line border-y border-line">{(items ?? []).map((i) => <li key={i.id} className="flex justify-between gap-3 py-3"><span className="font-semibold">{i.title}</span><span dir="ltr">{shekel(i.price, locale)}</span></li>)}</ul>
          {o.buyer_note && <p className="mt-4 whitespace-pre-line text-sm"><b>{to("noteToVendor")}:</b> {o.buyer_note}</p>}
          <h2 className="mt-8 text-xl font-extrabold">{to("timeline")}</h2>
          <div className="mt-3"><OrderTimeline events={events ?? []} /></div>
        </section>
        <dl className="grid content-start grid-cols-[1fr_auto] gap-y-2 rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line text-sm">
          <dt>{to("subtotal")}</dt><dd dir="ltr">{shekel(o.subtotal, locale)}</dd>
          <dt>{to("vat")}</dt><dd dir="ltr">{shekel(o.vat, locale)}</dd>
          <dt className="font-bold">{to("total")}</dt><dd className="font-bold" dir="ltr">{shekel(o.total, locale)}</dd>
          <dt className="text-ink-soft">{t("commissionLabel")}</dt><dd className="text-ink-soft" dir="ltr">{shekel(o.commission, locale)}</dd>
        </dl>
      </div>
    </div>
  );
}
