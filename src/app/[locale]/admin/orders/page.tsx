import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { hasSuperAdmin } from "@/lib/data/features";
import { shekel } from "@/lib/domain/pricing";
import { requireStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

const STATUSES = ["pending_vendor", "accepted", "in_production", "ready", "shipped", "delivered", "completed", "declined", "cancelled"];

/** Every marketplace order on the platform (numbers and amounts only; details need a logged reason). */
export default async function AdminOrders({ params, searchParams }: { params: Promise<{ locale: Locale }>; searchParams: Promise<{ status?: string; q?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireStaff(locale, ["admin", "support", "finance"]);
  if (!(await hasSuperAdmin())) notFound();
  const [t, to, format] = await Promise.all([getTranslations("sadmin"), getTranslations("orders"), getFormatter()]);
  const sp = await searchParams;
  const status = STATUSES.includes(sp.status ?? "") ? sp.status! : null;
  const q = (sp.q ?? "").replace(/[^A-Za-z0-9-]/g, "").slice(0, 20);
  const supabase = await createClient();
  let query = supabase.from("orders").select("id,number,status,total,commission,created_at,buyer_org_id,vendor_org_id").order("created_at", { ascending: false }).limit(200);
  if (status) query = query.eq("status", status);
  if (q) query = query.ilike("number", `%${q}%`);
  const { data } = await query;
  const ids = [...new Set((data ?? []).flatMap((o) => [o.buyer_org_id, o.vendor_org_id]))];
  const { data: names } = ids.length ? await supabase.rpc("org_display_names", { p_ids: ids }) : { data: [] };
  const name = new Map(((names ?? []) as { id: string; name: string }[]).map((n) => [n.id, n.name]));
  const tab = (on: boolean) => `inline-flex h-9 shrink-0 items-center rounded-full px-3 text-sm font-semibold ${on ? "bg-tunnel text-paper" : "bg-sheet ring-1 ring-line"}`;
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="display text-5xl">{t("ordersTitle")}</h1>
      <p className="mt-3 max-w-[70ch] text-ink-soft">{t("ordersIntro")}</p>
      <nav className="mt-5 flex gap-1 overflow-x-auto pb-1">
        <Link href="/admin/orders" className={tab(!status)}>{t("all")}</Link>
        {STATUSES.map((s) => <Link key={s} href={`/admin/orders?status=${s}`} className={tab(status === s)}>{to(`status_${s}`)}</Link>)}
      </nav>
      <form className="mt-4 flex gap-2" role="search"><input name="q" defaultValue={q} placeholder="TN-" dir="ltr" aria-label={t("searchOrder")} className="h-10 w-48 rounded-[var(--radius-field)] border border-line bg-sheet px-3" /><button className="h-10 rounded-full bg-tunnel px-4 text-sm font-semibold text-paper">{t("search")}</button></form>
      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[44rem] text-sm" data-testid="all-orders">
          <thead className="border-b border-line text-ink-soft"><tr>{["order", "vendor", "buyer", "status", "total", "date"].map((h) => <th key={h} className="py-2 text-start font-medium">{t(`col_${h}`)}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">
            {(data ?? []).map((o) => (
              <tr key={o.id}>
                <td className="py-2.5"><Link href={`/admin/orders/${o.id}`} className="font-semibold text-tunnel hover:underline" dir="ltr">{o.number}</Link></td>
                <td className="py-2.5">{name.get(o.vendor_org_id)}</td><td className="py-2.5">{name.get(o.buyer_org_id)}</td>
                <td className="py-2.5">{to(`status_${o.status}`)}</td><td className="py-2.5 tabular-nums" dir="ltr">{shekel(o.total, locale)}</td>
                <td className="py-2.5 text-ink-soft">{format.dateTime(new Date(o.created_at), { dateStyle: "short" })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
