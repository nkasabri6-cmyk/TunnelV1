import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";
import { CheckoutForm } from "@/components/orders/checkout-form";
import { buttonClass } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { removeCartItem } from "@/lib/actions/orders";
import { shekel, withVat } from "@/lib/domain/pricing";
import { can, getMyWorkspaces, requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Item = { id: string; selection: { quantity?: number }; offering_id: string;
  offerings: { title: string; slug: string; org_id: string; fulfillment: Record<string, boolean>; shipping_fee: number } | null };

export default async function CartPage({ params, searchParams }: { params: Promise<{ locale: Locale }>; searchParams: Promise<{ again?: string }> }) {
  const { locale } = await params;
  const again = (await searchParams).again;
  const tfe = await getTranslations("feed");
  setRequestLocale(locale);
  const profile = await requireProfile(locale, "/cart");
  const t = await getTranslations("orders");
  const supabase = await createClient();
  const { data } = await supabase.from("cart_items").select("id,selection,offering_id,offerings(title,slug,org_id,fulfillment,shipping_fee)")
    .eq("user_id", profile.id).order("created_at");
  const items = ((data ?? []) as unknown as Item[]).filter((i) => i.offerings);
  const priced = await Promise.all(items.map(async (i) => ({ i, r: (await supabase.rpc("price_offering", { p_offering: i.offering_id, p_sel: i.selection })).data as
    { ok: boolean; total?: number; vat_exempt?: boolean } })));
  const vendorIds = [...new Set(items.map((i) => i.offerings!.org_id))];
  const { data: names } = vendorIds.length ? await supabase.rpc("org_display_names", { p_ids: vendorIds }) : { data: [] };
  const vname = new Map((names as { id: string; name: string; slug: string }[] ?? []).map((n) => [n.id, n]));
  const { data: flag } = await supabase.from("feature_flags").select("enabled").eq("key", "marketplace.orders").maybeSingle();
  const buyers = (await getMyWorkspaces()).filter((w) => can(w, "orders.purchase") && !vendorIds.includes(w.id));
  const ful = (["pickup", "shipping", "digital"] as const).filter((f) => items.every((i) => i.offerings!.fulfillment?.[f]));
  const valid = priced.every((p) => p.r?.ok);

  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-[1100px] px-5 pb-24 pt-8 sm:px-8">
        <h1 className="display text-5xl text-tunnel">{t("cart")}</h1>
        {again && <div className="mt-6"><Notice tone={again === "1" ? "ok" : "warn"}>{again === "1" ? tfe("againAdded") : tfe("againNone")}</Notice></div>}
        {items.length === 0 ? (
          <div className="mt-8 grid gap-4"><p className="text-lg text-ink-soft">{t("cartEmpty")}</p>
            <Link href="/#catalog" className={buttonClass("primary", "md", "justify-self-start")}>{t("browse")}</Link></div>
        ) : (
          <div className="mt-8 grid gap-12 lg:grid-cols-[1.2fr_1fr]">
            <section>
              {vendorIds.map((v) => (
                <div key={v} className="mb-8">
                  <h2 className="border-b-2 border-ink pb-2 text-xl font-extrabold">{vname.get(v)?.name}</h2>
                  <ul className="divide-y divide-line">
                    {priced.filter((p) => p.i.offerings!.org_id === v).map(({ i, r }) => (
                      <li key={i.id} className="flex flex-wrap items-baseline justify-between gap-3 py-4">
                        <span className="grid">
                          <Link href={`/v/${vname.get(v)?.slug}/${i.offerings!.slug}`} className="font-bold hover:text-tunnel">{i.offerings!.title}</Link>
                          <span className="text-sm text-ink-soft">{t("qty", { count: i.selection.quantity ?? 1 })}</span>
                        </span>
                        <span className="flex items-center gap-3">
                          {r?.ok ? <span className="font-bold" dir="ltr">{shekel(withVat(r.total!, !!r.vat_exempt), locale)}</span>
                            : <span className="text-sm text-bad">{t("err_priceChanged")}</span>}
                          <form action={removeCartItem}><input type="hidden" name="id" value={i.id} /><button className={buttonClass("danger", "sm")}>{t("remove")}</button></form>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              <p className="text-sm text-ink-soft">{t("splitNote")}</p>
            </section>
            <section className="rounded-[var(--radius-panel)] bg-sheet p-6 ring-1 ring-line">
              <h2 className="mb-5 text-xl font-extrabold">{t("checkout")}</h2>
              {!flag?.enabled ? <Notice tone="warn">{t("err_notOpen")}</Notice>
                : !valid ? <Notice tone="bad">{t("fixCart")}</Notice>
                : buyers.length === 0 ? <Notice tone="warn">{t("needWorkspace")} <Link href="/app/new" className="font-semibold underline">{t("createWorkspace")}</Link></Notice>
                : ful.length === 0 ? <Notice tone="warn">{t("noCommonFulfillment")}</Notice>
                : <CheckoutForm itemIds={items.map((i) => i.id)} workspaces={buyers.map((w) => ({ id: w.id, slug: w.slug, name: w.name }))} fulfillments={[...ful]} />}
            </section>
          </div>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
