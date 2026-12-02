import type { Metadata } from "next";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";
import { buttonClass } from "@/components/ui/button";
import { IconChevron } from "@/components/ui/icons";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { buyerWorkspaces, stepOf, STEPS } from "@/lib/data/customer";
import { shekel } from "@/lib/domain/pricing";
import { categoryArt, mediaUrl } from "@/lib/media";

export const metadata: Metadata = { robots: { index: false } };
type Row = { id: string; number: string; status: string; total: number; created_at: string; vendor_org_id: string;
  order_items: { title: string; offering_id: string | null; offerings: { cover_path: string | null } | null }[] };
const ACTIVE = ["pending_vendor", "accepted", "in_production", "ready", "shipped", "delivered"];

export default async function MyOrders({ params, searchParams }: { params: Promise<{ locale: Locale }>; searchParams: Promise<{ tab?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const tq = await getTranslations("quotes");
  await requireProfile(locale, "/orders");
  const t = await getTranslations("app");
  const format = await getFormatter();
  const ws = await buyerWorkspaces();
  const supabase = await createClient();
  const { data } = ws.length ? await supabase.from("orders").select("id,number,status,total,created_at,vendor_org_id,order_items(title,offering_id,offerings(cover_path))")
    .in("buyer_org_id", ws.map((w) => w.id)).order("created_at", { ascending: false }).limit(100) : { data: [] };
  const rows = (data ?? []) as unknown as Row[];
  const vendorIds = [...new Set(rows.map((r) => r.vendor_org_id))];
  const { data: names } = vendorIds.length ? await supabase.rpc("org_display_names", { p_ids: vendorIds }) : { data: [] };
  const { data: pages } = vendorIds.length ? await supabase.from("vendor_pages").select("org_id,logo_path").in("org_id", vendorIds) : { data: [] };
  const name = new Map(((names ?? []) as { id: string; name: string }[]).map((n) => [n.id, n.name]));
  const logo = new Map(((pages ?? []) as { org_id: string; logo_path: string | null }[]).map((p) => [p.org_id, mediaUrl(p.logo_path)]));
  const tab = (await searchParams).tab === "past" ? "past" : "active";
  const shown = rows.filter((r) => (tab === "active") === ACTIVE.includes(r.status));
  const tabCls = (on: boolean) => `inline-flex h-10 items-center rounded-full px-5 font-bold ${on ? "bg-ink text-paper" : "bg-paper ring-1 ring-line hover:ring-ink"}`;

  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-3xl px-5 pt-6 pb-24 sm:px-8 sm:pt-10">
        <h1 className="text-[clamp(1.8rem,5vw,2.4rem)] font-extrabold leading-tight tracking-[-0.01em]">{t("myOrders")}</h1>
        <nav className="mt-5 flex gap-2" aria-label={t("myOrders")}>
          <Link href="/orders" className={tabCls(tab === "active")} aria-current={tab === "active" ? "page" : undefined}>{t("active")}</Link>
          <Link href="/orders?tab=past" className={tabCls(tab === "past")} aria-current={tab === "past" ? "page" : undefined}>{t("past")}</Link>
          <Link href="/quotes" className={tabCls(false)}>{tq("title")}</Link>
        </nav>
        {shown.length === 0 ? (
          <div className="mt-10 grid justify-items-center gap-4 rounded-[24px] bg-cream p-8 text-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={categoryArt("print")} alt="" className="w-48" />
            <p className="max-w-[36ch] text-lg">{t("noOrders")}</p>
            <Link href="/" className={buttonClass("primary")}>{t("startShopping")}</Link>
          </div>
        ) : (
          <ul className="mt-6 grid gap-3">
            {shown.map((r) => {
              const step = stepOf(r.status);
              const img = mediaUrl(r.order_items[0]?.offerings?.cover_path) ?? logo.get(r.vendor_org_id) ?? categoryArt("print");
              return (
                <li key={r.id}>
                  <Link href={`/orders/${r.id}`} className="group grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-4 rounded-[20px] bg-paper p-3 pe-4 shadow-[var(--shadow-card)] ring-1 ring-line hover:ring-tunnel">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={img} alt="" className="size-[4.5rem] rounded-[14px] bg-cream object-cover" />
                    <span className="min-w-0">
                      <span className="block truncate font-bold">{r.order_items.map((i) => i.title).join(" · ")}</span>
                      <span className="block truncate text-sm text-ink-soft">{name.get(r.vendor_org_id)} · {format.dateTime(new Date(r.created_at), { dateStyle: "medium" })}</span>
                      <span className="mt-1.5 flex items-center gap-2">
                        <span className={`text-sm font-bold ${step < 0 ? "text-bad" : r.status === "completed" ? "text-ok" : "text-tunnel"}`}>{t(`st_${r.status}`)}</span>
                        {step >= 0 && r.status !== "completed" && (
                          <span aria-hidden className="flex gap-1">{STEPS.map((s, i) => <span key={s} className={`h-1.5 w-5 rounded-full ${i <= step ? "bg-tunnel" : "bg-line"}`} />)}</span>
                        )}
                      </span>
                    </span>
                    <span className="flex items-center gap-1 font-extrabold"><span dir="ltr">{shekel(r.total, locale)}</span><IconChevron className="size-4 text-ink-soft" /></span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
