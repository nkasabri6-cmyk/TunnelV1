import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";
import { CheckoutForm } from "@/components/orders/checkout-form";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClass } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { createPersonalWorkspace } from "@/lib/actions/customer";
import { CouponForm } from "@/components/promotions/forms";
import { hasPromotions } from "@/lib/data/features";
import { mediaUrl, categoryArt } from "@/lib/media";
import { removeCartItem } from "@/lib/actions/orders";
import { shekel, withVat } from "@/lib/domain/pricing";
import { can, getMyWorkspaces, requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Item = { id: string; selection: { quantity?: number }; offering_id: string;
  offerings: { title: string; slug: string; org_id: string; fulfillment: Record<string, boolean>; shipping_fee: number; cover_path: string | null } | null };

export default async function CartPage({ params, searchParams }: { params: Promise<{ locale: Locale }>; searchParams: Promise<{ again?: string }> }) {
  const { locale } = await params;
  const again = (await searchParams).again;
  const tfe = await getTranslations("feed");
  const ta = await getTranslations("app");
  setRequestLocale(locale);
  const profile = await requireProfile(locale, "/cart");
  const t = await getTranslations("orders");
  const supabase = await createClient();
  const { data } = await supabase.from("cart_items").select("*, offerings(title,slug,org_id,fulfillment,shipping_fee,cover_path)")
    .eq("user_id", profile.id).order("created_at");
  const items = ((data ?? []) as unknown as Item[]).filter((i) => i.offerings);
  const priced = await Promise.all(items.map(async (i) => ({ i, r: (await supabase.rpc("price_offering", { p_offering: i.offering_id, p_sel: i.selection })).data as
    { ok: boolean; total?: number; vat_exempt?: boolean } })));
  const vendorIds = [...new Set(items.map((i) => i.offerings!.org_id))];
  const { data: names } = vendorIds.length ? await supabase.rpc("org_display_names", { p_ids: vendorIds }) : { data: [] };
  const vname = new Map((names as { id: string; name: string; slug: string }[] ?? []).map((n) => [n.id, n]));
  const { data: flag } = await supabase.from("feature_flags").select("enabled").eq("key", "marketplace.orders").maybeSingle();
  const promos = await hasPromotions();
  const { data: discData } = promos && items.length ? await supabase.rpc("cart_discounts") : { data: [] };
  const disc = new Map(((discData ?? []) as { vendor: string; discount: number; title: string; code: string | null; package?: string | null }[]).map((d) => [d.vendor, d]));
  const { data: coupons } = promos && items.length ? await supabase.from("cart_coupons").select("vendor_org_id,code") : { data: [] };
  const coupon = new Map(((coupons ?? []) as { vendor_org_id: string; code: string }[]).map((c) => [c.vendor_org_id, c.code]));
  const tp = await getTranslations("promo");
  const ts = await getTranslations("store");
  const buyers = (await getMyWorkspaces()).filter((w) => can(w, "orders.purchase") && !vendorIds.includes(w.id));
  const ful = (["pickup", "shipping", "digital"] as const).filter((f) => items.every((i) => i.offerings!.fulfillment?.[f]));
  const valid = priced.every((p) => p.r?.ok);

  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-[1100px] px-5 pb-24 pt-8 sm:px-8">
        <h1 className="text-[clamp(1.8rem,5vw,2.4rem)] font-extrabold leading-tight tracking-[-0.01em]">{t("cart")}</h1>
        {again && <div className="mt-6"><Notice tone={again === "1" ? "ok" : "warn"}>{again === "1" ? tfe("againAdded") : tfe("againNone")}</Notice></div>}
        {items.length === 0 ? (
          <div className="mt-8"><EmptyState title={t("cartEmpty")} body={t("cartEmptyBody")} testId="cart-empty"
            action={<Link href="/#catalog" className={buttonClass("primary", "md")}>{t("browse")}</Link>} /></div>
        ) : (
          <div className="mt-8 grid gap-12 lg:grid-cols-[1.2fr_1fr]">
            <section>
              {vendorIds.map((v) => (
                <div key={v} className="mb-8">
                  <h2 className="border-b border-line pb-2 text-lg font-extrabold">{vname.get(v)?.name}</h2>
                  <ul className="divide-y divide-line">
                    {priced.filter((p) => p.i.offerings!.org_id === v).map(({ i, r }) => (
                      <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                        <span className="flex min-w-0 items-center gap-3">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={mediaUrl(i.offerings!.cover_path) ?? categoryArt("print")} alt="" className="size-16 shrink-0 rounded-[12px] bg-cream object-cover" />
                        <span className="grid min-w-0">
                          <Link href={`/v/${vname.get(v)?.slug}/${i.offerings!.slug}`} className="font-bold hover:text-tunnel">{i.offerings!.title}</Link>
                          <span className="text-sm text-ink-soft">{t("qty", { count: i.selection.quantity ?? 1 })}{(i as { package_id?: string | null }).package_id ? <span className="ms-2 rounded-full bg-sky px-2 py-0.5 text-xs font-semibold text-cassis">{ts("pkgInCart")}</span> : null}</span>
                        </span>
                        </span>
                        <span className="flex items-center gap-3">
                          {r?.ok ? <span className="font-bold" dir="ltr">{shekel(withVat(r.total!, !!r.vat_exempt), locale)}</span>
                            : <span className="text-sm text-bad">{t("err_priceChanged")}</span>}
                          <form action={removeCartItem}><input type="hidden" name="id" value={i.id} /><button className={buttonClass("danger", "sm")}>{t("remove")}</button></form>
                        </span>
                      </li>
                    ))}
                  </ul>
                  {disc.get(v) && (() => {
                    const d = disc.get(v)!;
                    const exempt = !!priced.find((p) => p.i.offerings!.org_id === v)?.r?.vat_exempt;
                    return <p className="flex items-center justify-between gap-3 rounded-[12px] bg-wine-tint px-3 py-2 text-[0.95rem] font-semibold text-wine">
                      <span>{d.package ? ts("pkgPriceLine", { title: d.title }) : tp("discountLine", { title: d.title })}</span><span dir="ltr">−{shekel(withVat(d.discount, exempt), locale)}</span></p>;
                  })()}
                  {promos && <CouponForm vendor={v} code={coupon.get(v) ?? null} vendorName={vname.get(v)?.name ?? ""} />}
                </div>
              ))}
              <p className="text-sm text-ink-soft">{t("splitNote")}</p>
            </section>
            <section className="self-start rounded-[24px] bg-paper p-6 shadow-[var(--shadow-float)] ring-1 ring-line lg:sticky lg:top-24">
              <h2 className="mb-5 text-xl font-extrabold">{t("checkout")}</h2>
              {!flag?.enabled ? <Notice tone="warn">{t("err_notOpen")}</Notice>
                : !valid ? <Notice tone="bad">{t("fixCart")}</Notice>
                : buyers.length === 0 ? (
                  <form action={createPersonalWorkspace} className="grid gap-3">
                    <p className="text-ink-soft">{ta("personalNote")}</p>
                    <button className={buttonClass("primary", "lg", "w-full")}>{ta("continueOrder")}</button>
                  </form>
                )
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
