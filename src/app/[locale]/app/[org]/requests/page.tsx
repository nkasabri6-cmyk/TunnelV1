import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { buttonClass } from "@/components/ui/button";
import { Notice, StatusPill } from "@/components/ui/notice";
import { getCategoryTree } from "@/lib/data/catalog";
import { localName } from "@/lib/domain/localized";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Rfq = { id: string; title: string; status: string; created_at: string; category_id: string; buyer_org_id: string; needed_by: string | null };

export default async function RequestsPage({ params, searchParams }: { params: Promise<{ locale: Locale; org: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  const t = await getTranslations("orders");
  const format = await getFormatter();
  if (!can("orders.view") && !can("orders.purchase") && !can("orders.manage")) return <Notice tone="warn">{t("noAccess")}</Notice>;
  const isVendor = ws.vendor_status === "approved" && can("orders.manage");
  const tab = (await searchParams).tab === "incoming" && isVendor ? "incoming" : (await searchParams).tab === "mine" || !isVendor ? "mine" : "incoming";
  const supabase = await createClient();
  let q = supabase.from("quote_requests").select("id,title,status,created_at,category_id,buyer_org_id,needed_by").order("created_at", { ascending: false }).limit(200);
  q = tab === "mine" ? q.eq("buyer_org_id", ws.id) : q.neq("buyer_org_id", ws.id);
  const rows = ((await q).data ?? []) as Rfq[];
  const tree = await getCategoryTree();
  const cat = new Map(tree.flatMap((top) => [[top.id, localName(top, locale)] as const, ...top.children.map((c) => [c.id, localName(c, locale)] as const)]));
  const tabCls = (on: boolean) => `rounded-full px-4 py-2 font-semibold ${on ? "bg-tunnel text-paper" : "hover:bg-ink/5"}`;

  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="display text-5xl text-tunnel">{t("requests")}</h1>
        {can("orders.purchase") && <Link href={`/app/${ws.slug}/requests/new`} className={buttonClass("primary")}>{t("newRfq")}</Link>}
      </div>
      <p className="mt-3 max-w-[64ch] text-ink-soft">{t("requestsIntro")}</p>
      {isVendor && (
        <nav className="mt-6 flex gap-2">
          <Link href={`/app/${ws.slug}/requests?tab=incoming`} className={tabCls(tab === "incoming")}>{t("incoming")}</Link>
          <Link href={`/app/${ws.slug}/requests?tab=mine`} className={tabCls(tab === "mine")}>{t("mine")}</Link>
        </nav>
      )}
      {rows.length === 0 ? <p className="mt-8 text-ink-soft">{tab === "incoming" ? t("noIncoming") : t("noRequests")}</p> : (
        <ul className="mt-6 divide-y divide-line border-y border-line">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/app/${ws.slug}/requests/${r.id}`} className="grid gap-1 py-4 hover:text-tunnel sm:grid-cols-[1fr_auto_auto] sm:items-center sm:gap-6">
                <span><span className="font-bold">{r.title}</span><span className="ms-3 text-sm text-ink-soft">{cat.get(r.category_id)}</span></span>
                <span className="text-sm text-ink-soft">{r.needed_by ? t("by", { date: format.dateTime(new Date(r.needed_by), { dateStyle: "medium" }) }) : format.dateTime(new Date(r.created_at), { dateStyle: "medium" })}</span>
                <StatusPill status={r.status === "open" ? "pending" : r.status === "awarded" ? "approved" : "none"}>{t(`rfq_${r.status}`)}</StatusPill>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
