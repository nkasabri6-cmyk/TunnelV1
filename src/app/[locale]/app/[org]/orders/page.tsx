import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { Notice, StatusPill } from "@/components/ui/notice";
import { STATUS_TONE, type OrderStatus } from "@/lib/domain/order-flow";
import { shekel } from "@/lib/domain/pricing";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Row = { id: string; number: string; status: OrderStatus; total: number; created_at: string; buyer_org_id: string; vendor_org_id: string; order_items: { title: string }[] };

export default async function OrdersPage({ params, searchParams }: { params: Promise<{ locale: Locale; org: string }>; searchParams: Promise<{ tab?: string; placed?: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  const t = await getTranslations("orders");
  const format = await getFormatter();
  if (!can("orders.view") && !can("orders.purchase")) return <Notice tone="warn">{t("noAccess")}</Notice>;
  const sp = await searchParams;
  const tab = sp.tab === "sales" || (sp.tab !== "purchases" && ws.vendor_status === "approved") ? "sales" : "purchases";
  const supabase = await createClient();
  const { data } = await supabase.from("orders").select("id,number,status,total,created_at,buyer_org_id,vendor_org_id,order_items(title)")
    .eq(tab === "sales" ? "vendor_org_id" : "buyer_org_id", ws.id).order("created_at", { ascending: false }).limit(200);
  const rows = (data ?? []) as Row[];
  const other = [...new Set(rows.map((r) => (tab === "sales" ? r.buyer_org_id : r.vendor_org_id)))];
  const { data: names } = other.length ? await supabase.rpc("org_display_names", { p_ids: other }) : { data: [] };
  const name = new Map(((names ?? []) as { id: string; name: string }[]).map((n) => [n.id, n.name]));
  const tabCls = (on: boolean) => `rounded-full px-4 py-2 font-semibold ${on ? "bg-tunnel text-paper" : "hover:bg-ink/5"}`;

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="display text-5xl text-tunnel">{t("title")}</h1>
      {sp.placed && <div className="mt-6"><Notice tone="ok">{t("placedMany", { count: Number(sp.placed) || 1 })}</Notice></div>}
      <nav className="mt-6 flex gap-2" aria-label={t("title")}>
        <Link href={`/app/${ws.slug}/orders?tab=purchases`} className={tabCls(tab === "purchases")} aria-current={tab === "purchases" ? "page" : undefined}>{t("purchases")}</Link>
        {ws.vendor_status !== "none" && <Link href={`/app/${ws.slug}/orders?tab=sales`} className={tabCls(tab === "sales")} aria-current={tab === "sales" ? "page" : undefined}>{t("sales")}</Link>}
      </nav>
      {rows.length === 0 ? <p className="mt-8 text-ink-soft">{tab === "sales" ? t("noSales") : t("noPurchases")}</p> : (
        <ul className="mt-6 divide-y divide-line border-y border-line">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/app/${ws.slug}/orders/${r.id}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 py-4 hover:text-tunnel sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] sm:gap-6">
                <span className="order-3 justify-self-start text-sm font-bold text-ink-soft sm:order-none sm:text-base sm:text-ink" dir="ltr">{r.number}</span>
                <span className="order-1 min-w-0 sm:order-none">
                  <span className="block font-semibold">{r.order_items.map((i) => i.title).join(" · ") || "—"}</span>
                  <span className="block text-sm text-ink-soft">{name.get(tab === "sales" ? r.buyer_org_id : r.vendor_org_id) ?? "—"}<span className="ms-3">{format.dateTime(new Date(r.created_at), { dateStyle: "medium" })}</span></span>
                </span>
                <span className="order-2 justify-self-end font-semibold sm:order-none" dir="ltr">{shekel(r.total, locale)}</span>
                <span className="order-4 justify-self-end sm:order-none"><StatusPill status={STATUS_TONE[r.status]}>{t(`status_${r.status}`)}</StatusPill></span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
