import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { CampaignForm } from "@/components/campaigns/form";
import { assignOrderProject } from "@/lib/actions/campaigns";
import { hasCampaigns } from "@/lib/data/features";
import { shekel } from "@/lib/domain/pricing";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Purchase = { id: string; number: string; vendor_org_id: string; status: string; total: number; subtotal: number; created_at: string; buyer_project_id: string | null };

/** B2B: what this business buys from other businesses on TUNNEL — suppliers, spend, and which project each purchase belongs to. */
export default async function Purchasing({ params }: { params: Promise<{ locale: Locale; org: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  if (!can("orders.purchase") || !(await hasCampaigns())) notFound();
  const [t, to, format] = await Promise.all([getTranslations("campaigns"), getTranslations("orders"), getFormatter()]);
  const supabase = await createClient();
  const [{ data: orders }, { data: projects }] = await Promise.all([
    supabase.from("orders").select("id, number, vendor_org_id, status, total, subtotal, created_at, buyer_project_id").eq("buyer_org_id", ws.id).order("created_at", { ascending: false }).limit(200),
    supabase.from("projects").select("id, title").eq("org_id", ws.id).neq("status", "cancelled").order("created_at", { ascending: false }).limit(100),
  ]);
  const rows = (orders ?? []) as Purchase[];
  const live = rows.filter((o) => !["declined", "cancelled"].includes(o.status));
  const ids = [...new Set(rows.map((o) => o.vendor_org_id))];
  const { data: names } = ids.length ? await supabase.rpc("org_display_names", { p_ids: ids }) : { data: [] };
  const name = new Map(((names ?? []) as { id: string; name: string }[]).map((n) => [n.id, n.name]));
  const suppliers = ids.map((id) => {
    const os = live.filter((o) => o.vendor_org_id === id);
    return { id, name: name.get(id) ?? "—", n: os.length, spend: os.reduce((a, o) => a + o.subtotal, 0), last: os[0]?.created_at };
  }).filter((s) => s.n > 0).sort((a, b) => b.spend - a.spend);
  const money = (a: number) => <span dir="ltr">{shekel(a, locale)}</span>;
  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="display text-5xl text-tunnel">{t("purchasing")}</h1><p className="mt-2 max-w-[60ch] text-ink-soft">{t("purchasingSub")}</p></div>
        <div className="flex flex-wrap gap-2">
          <Link href="/" className={buttonClass("primary")}>{t("buyNew")}</Link>
          <Link href="/campaigns/new" className={buttonClass("quiet")}>{t("new")}</Link>
        </div>
      </div>
      {rows.length === 0 ? <div className="mt-8"><EmptyState title={t("noPurchases")} action={<Link href="/" className={buttonClass("primary")}>{t("buyNew")}</Link>} /></div> : (
        <>
          <dl className="mt-6 grid gap-3 sm:grid-cols-3">
            <div className="rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line"><dt className="text-sm text-ink-soft">{t("spend")}</dt><dd className="text-2xl font-extrabold">{money(live.reduce((a, o) => a + o.subtotal, 0))}</dd></div>
            <div className="rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line"><dt className="text-sm text-ink-soft">{t("ordersN")}</dt><dd className="text-2xl font-extrabold">{live.length}</dd></div>
            <div className="rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line"><dt className="text-sm text-ink-soft">{t("suppliers")}</dt><dd className="text-2xl font-extrabold">{suppliers.length}</dd></div>
          </dl>
          <h2 className="mt-10 text-xl font-extrabold">{t("suppliers")}</h2>
          <ul className="mt-3 divide-y divide-line rounded-[var(--radius-panel)] bg-sheet ring-1 ring-line" data-testid="suppliers">
            {suppliers.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                <b className="flex-1">{s.name}</b><span className="text-ink-soft">{t("ordersN")}: {s.n}</span><span className="font-bold">{money(s.spend)}</span>
                {s.last && <span className="text-ink-soft">{t("lastOrder")}: {format.dateTime(new Date(s.last), { dateStyle: "medium" })}</span>}
              </li>
            ))}
          </ul>
          <h2 className="mt-10 text-xl font-extrabold">{t("purchases")}</h2>
          <ul className="mt-3 grid gap-2" data-testid="purchases">
            {rows.map((o) => (
              <li key={o.id} className="grid gap-2 rounded-[var(--radius-panel)] bg-sheet p-4 ring-1 ring-line md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
                <span className="min-w-0"><Link href={`/app/${ws.slug}/orders/${o.id}`} className="font-bold text-tunnel hover:underline" dir="ltr">{o.number}</Link>
                  <span className="text-sm text-ink-soft"> · {name.get(o.vendor_org_id)} · {to(`status_${o.status}`)} · {money(o.total)}</span></span>
                {(projects ?? []).length > 0 && (
                  <CampaignForm action={assignOrderProject} submit={t("assign")} variant="quiet" size="sm" className="flex flex-wrap items-center gap-2">
                    <input type="hidden" name="order" value={o.id} />
                    <select name="project" defaultValue={o.buyer_project_id ?? ""} aria-label={t("project")} className="h-9 max-w-56 rounded-[var(--radius-field)] border border-line bg-paper px-2 text-sm">
                      <option value="">{t("noProject")}</option>{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                    </select>
                  </CampaignForm>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
