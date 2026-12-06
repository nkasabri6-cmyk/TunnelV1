import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PackageBox } from "@/components/store/package-box";
import { ReportButton } from "@/components/trust/report-button";
import { hasTrust } from "@/lib/data/features";
import type { PackageTerms } from "@/lib/domain/package-terms";
import { Link } from "@/i18n/navigation";
import { dealFor, publicDeals } from "@/lib/data/deals";
import { shekel } from "@/lib/domain/pricing";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";
import { ProductPurchase, type Inventory } from "@/components/store/product-purchase";
import { getCategoryTree } from "@/lib/data/catalog";
import { offering, vendor as getVendor } from "@/lib/data/store";
import { categoryArt, mediaUrl } from "@/lib/media";
import { IconClock, IconTruck } from "@/components/ui/icons";
import { localName } from "@/lib/domain/localized";
import { offeringText } from "@/lib/domain/offering-text";
import { offeringConfigSchema } from "@/lib/domain/pricing";
import { createClient } from "@/lib/supabase/server";
import { getUser } from "@/lib/session";
import { buyerWorkspaces } from "@/lib/data/customer";
import type { BriefField } from "@/components/orders/brief-form";

type P = { params: Promise<{ locale: Locale; vendor: string; slug: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { locale, vendor, slug } = await params;
  const d = await offering(vendor, slug);
  if (!d) return {};
  const txt = offeringText(d.offering, locale);
  return { title: `${txt.title} — ${d.vendor.name}`, description: txt.summary || undefined };
}

export default async function ProductPage({ params }: P) {
  const { locale, vendor, slug } = await params;
  setRequestLocale(locale);
  const d = await offering(vendor, slug);
  const deal = d ? dealFor(await publicDeals([d.vendor.id]), d.vendor.id, d.offering.id) : null;
  const tpr = await getTranslations("promo");
  if (!d) notFound();
  const f = d.offering;
  const txt = offeringText(f, locale);
  const cfg = offeringConfigSchema.parse(f.config);
  const t = await getTranslations("store");
  const tree = await getCategoryTree();
  const top = tree.find((c) => c.id === f.category_id || c.children.some((s) => s.id === f.category_id));
  const sub = top?.children.find((s) => s.id === f.category_id);
  const supabase = await createClient();
  const [{ data: flag }, { data: briefTpl }, user] = await Promise.all([
    supabase.from("feature_flags").select("enabled").eq("key", "marketplace.orders").maybeSingle(),
    supabase.rpc("brief_for_category", { p_category: f.category_id }),
    getUser(),
  ]);
  const [{ data: stockRow }, { data: variants }] = await Promise.all([
    supabase.from("offerings").select("stock").eq("id", f.id).maybeSingle(),
    supabase.from("offering_variants").select("options,sku,stock").eq("offering_id", f.id),
  ]);
  const inventory = (stockRow?.stock != null || (variants ?? []).some((v) => v.stock != null))
    ? { stock: (stockRow?.stock ?? null) as number | null, variants: (variants ?? []) as Inventory["variants"] } : undefined;
  const buyerWs = user ? (await buyerWorkspaces())[0] : undefined;
  const buyer = user && buyerWs ? { orgId: buyerWs.id, userId: user.id } : undefined;
  const briefFields = [...((briefTpl as { fields?: BriefField[] } | null)?.fields ?? []), ...(((f as { brief_fields?: BriefField[] }).brief_fields) ?? [])];

  const v = await getVendor(d.vendor.slug);
  const logo = mediaUrl((v?.page as { logo_path?: string | null } | null)?.logo_path);
  const img = mediaUrl((f as { cover_path?: string | null }).cover_path) ?? categoryArt(top?.slug);
  const tp = await getTranslations("product");
  const ful = (["pickup", "shipping", "digital"] as const).filter((k) => f.fulfillment?.[k]).map((k) => t(`fulfill_${k}`)).join(" · ");

  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-[1240px] pb-24 sm:px-8">
        <div className="grid gap-8 lg:mt-8 lg:grid-cols-[1.1fr_1fr] lg:gap-12">
          <div className="min-w-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={img} alt="" className="aspect-[4/3] w-full bg-cream object-cover sm:rounded-[20px]" />
            <div className="px-5 sm:px-0">
              <nav aria-label="breadcrumb" className="mt-5 text-sm text-ink-soft">
                <ol className="flex flex-wrap gap-2">
                  {top && <li><Link href={`/c/${top.slug}`} className="hover:text-tunnel">{localName(top, locale)}</Link></li>}
                  {sub && (<><li aria-hidden>/</li><li><Link href={`/c/${sub.slug}`} className="hover:text-tunnel">{localName(sub, locale)}</Link></li></>)}
                </ol>
              </nav>
              <h1 lang={txt.lang} className="mt-2 text-[clamp(1.8rem,5vw,2.6rem)] font-extrabold leading-tight tracking-[-0.01em]">{txt.title}</h1>
              {deal && (
                <p className="mt-3 inline-flex flex-wrap items-center gap-2 font-semibold">
                  <span className="rounded-full bg-wine px-2.5 py-0.5 text-sm font-bold text-paper">{deal.kind === "percent" ? tpr("off", { n: deal.value }) : tpr("offAmount", { amount: shekel(deal.value, locale) })}</span>
                  {tpr("onProduct", { title: deal.title })}
                </p>
              )}
              <Link href={`/v/${d.vendor.slug}`} className="mt-3 inline-flex items-center gap-2.5 rounded-full py-1.5 ps-1.5 pe-4 font-semibold ring-1 ring-line hover:ring-ink">
                {logo
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={logo} alt="" className="size-8 rounded-full" />
                  : <span aria-hidden className="grid size-8 place-items-center rounded-full bg-mist text-sm font-bold">{d.vendor.name[0]}</span>}
                {d.vendor.name}
              </Link>
              {txt.summary && <p lang={txt.lang} className="mt-5 max-w-[60ch] text-lg text-ink-soft">{txt.summary}</p>}
              <ul className="mt-5 flex flex-wrap gap-2 text-sm">
                <li className="inline-flex h-9 items-center gap-1.5 rounded-full bg-mist px-3"><IconClock className="size-4" />{t("leadDays", { count: f.lead_time_days })}</li>
                {ful && <li className="inline-flex h-9 items-center gap-1.5 rounded-full bg-mist px-3"><IconTruck className="size-4" />{ful}</li>}
                {typeof f.revisions === "number" && <li className="inline-flex h-9 items-center gap-1.5 rounded-full bg-mist px-3" data-testid="revisions-chip">{(await getTranslations("versions"))("includedChip", { n: f.revisions })}</li>}
              </ul>
              {(() => { const pt = f.package_terms as PackageTerms | null | undefined; return pt?.items?.length ? <PackageBox terms={pt} /> : null; })()}
              {f.description && <div lang={f.content_locale} className="mt-6 max-w-[65ch] whitespace-pre-line leading-relaxed">{f.description}</div>}
              {user && (await hasTrust()) && <div className="mt-3" data-testid="report-offering"><ReportButton kind="offering" target={f.id} /></div>}
              <ol className="mt-8 grid gap-3 sm:grid-cols-3">
                {(["step1", "step2", "step3"] as const).map((k, i) => (
                  <li key={k} className="flex gap-3 border-t border-line pt-3">
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-mist text-sm font-bold">{i + 1}</span>
                    <span className="text-[0.95rem] leading-snug">{tp(k)}</span>
                  </li>
                ))}
              </ol>
              <p className="mt-6 text-sm text-ink-soft">{d.vendor.vat_exempt ? t("exemptNote") : t("vatNote")}</p>
            </div>
          </div>
          <section aria-label={t("configure")} className="px-5 sm:px-0 lg:sticky lg:top-24 lg:self-start">
            <div className="rounded-[20px] bg-paper p-5 shadow-[0_6px_28px_-14px_rgb(34_34_34/0.28)] ring-1 ring-line sm:p-7">
              <ProductPurchase buyer={buyer} inventory={inventory} digital={f.kind === "digital"} quantityLabel={f.kind === "subscription" ? (await getTranslations("packages"))("monthsLabel") : undefined} offeringId={f.id} vendorId={d.vendor.id} categoryId={f.category_id} config={cfg} leadDays={f.lead_time_days}
                vatExempt={d.vendor.vat_exempt} ordersOpen={!!flag?.enabled} loggedIn={!!user} briefFields={briefFields}
                nextPath={`/v/${d.vendor.slug}/${slug}`} />
            </div>
          </section>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
