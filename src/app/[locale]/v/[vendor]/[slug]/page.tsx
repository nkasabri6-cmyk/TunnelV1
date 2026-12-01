import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";
import { ProductPurchase } from "@/components/store/product-purchase";
import { getCategoryTree } from "@/lib/data/catalog";
import { offering } from "@/lib/data/store";
import { localName } from "@/lib/domain/localized";
import { offeringText } from "@/lib/domain/offering-text";
import { offeringConfigSchema } from "@/lib/domain/pricing";
import { createClient } from "@/lib/supabase/server";
import { getUser } from "@/lib/session";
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
  const briefFields = [...((briefTpl as { fields?: BriefField[] } | null)?.fields ?? []), ...(((f as { brief_fields?: BriefField[] }).brief_fields) ?? [])];

  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-[1240px] px-5 pb-24 sm:px-8">
        <nav aria-label="breadcrumb" className="mt-6 text-sm text-ink-soft">
          <ol className="flex flex-wrap gap-2">
            {top && <li><Link href={`/c/${top.slug}`} className="hover:text-tunnel">{localName(top, locale)}</Link></li>}
            {sub && (<><li aria-hidden>/</li><li><Link href={`/c/${sub.slug}`} className="hover:text-tunnel">{localName(sub, locale)}</Link></li></>)}
          </ol>
        </nav>
        <div className="mt-6 grid gap-12 lg:grid-cols-[1.1fr_1fr]">
          <div>
            <h1 lang={txt.lang} className="display text-[clamp(2.4rem,6vw,4.4rem)] text-tunnel">{txt.title}</h1>
            <p className="mt-4 text-lg">
              {t("by")} <Link href={`/v/${d.vendor.slug}`} className="font-bold text-tunnel underline-offset-4 hover:underline">{d.vendor.name}</Link>
            </p>
            {txt.summary && <p lang={txt.lang} className="mt-6 max-w-[60ch] text-xl text-ink-soft">{txt.summary}</p>}
            {f.description && <div lang={f.content_locale} className="mt-8 max-w-[65ch] whitespace-pre-line leading-relaxed">{f.description}</div>}
            <dl className="mt-10 grid max-w-md grid-cols-[auto_1fr] gap-x-6 gap-y-2 border-t-2 border-ink pt-5 text-[0.95rem]">
              <dt className="text-ink-soft">{t("fulfillment")}</dt>
              <dd>{(["pickup", "shipping", "digital"] as const).filter((k) => f.fulfillment?.[k]).map((k) => t(`fulfill_${k}`)).join(" · ")}</dd>
              <dt className="text-ink-soft">{t("vat")}</dt><dd>{d.vendor.vat_exempt ? t("exemptNote") : t("vatNote")}</dd>
            </dl>
          </div>
          <section aria-label={t("configure")} className="lg:sticky lg:top-6 lg:self-start">
            <div className="rounded-[var(--radius-panel)] bg-sheet p-6 ring-1 ring-line sm:p-8">
              <ProductPurchase offeringId={f.id} vendorId={d.vendor.id} categoryId={f.category_id} config={cfg} leadDays={f.lead_time_days}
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
