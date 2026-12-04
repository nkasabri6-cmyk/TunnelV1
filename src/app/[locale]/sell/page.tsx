import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link, redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";
import { ApplyForm } from "@/components/apply/apply-form";
import { buttonClass } from "@/components/ui/button";
import { getCategoryTree } from "@/lib/data/catalog";
import { hasApplications } from "@/lib/data/features";
import { localName } from "@/lib/domain/localized";
import { BUSINESS_TYPES } from "@/lib/domain/validation";
import { can, getMyWorkspaces, getUser } from "@/lib/session";

type P = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "apply" });
  return { title: t("title") };
}

/** Businesses join by application only: no self-made business account. TUNNEL reviews, then sends a one-time invite. */
export default async function SellEntry({ params }: P) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (await getUser()) {
    const ws = (await getMyWorkspaces()).find((w) => can(w, "vendor.manage") && w.business_types.some((b) => b !== "customer"));
    if (ws) redirect({ href: `/app/${ws.slug}/sell`, locale });
  }
  const t = await getTranslations("apply");
  const th = await getTranslations("home");
  const tb = await getTranslations("businessTypes");
  const n = await getTranslations("nav");
  const open = await hasApplications();
  const tree = await getCategoryTree();
  const types = BUSINESS_TYPES.filter((b) => b !== "customer").map((b) => ({ value: b, label: tb(b) }));
  const categories = tree.map((c) => ({ value: c.id, label: localName(c, locale) }));
  const steps = ["step1", "step2", "step3", "step4"] as const;
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto grid max-w-[1240px] gap-12 px-5 pb-24 pt-10 sm:px-8 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
        <section className="lg:sticky lg:top-28 lg:self-start">
          <h1 className="tn-marquee text-[clamp(2.2rem,5vw,3.4rem)] font-extrabold leading-[1.05] tracking-[-0.02em]">{t("title")}</h1>
          <p className="mt-4 max-w-[46ch] text-lg text-ink-soft">{th("sellBody")}</p>
          <ol className="mt-8 grid gap-4">
            {steps.map((s, i) => (
              <li key={s} className="flex gap-4">
                <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-mist font-bold">{i + 1}</span>
                <span><span className="block font-bold">{t(`${s}Title`)}</span><span className="text-ink-soft">{t(`${s}Body`)}</span></span>
              </li>
            ))}
          </ol>
          <p className="mt-8 text-[0.95rem] text-ink-soft">{t("haveInvite")} <Link href="/login?next=/app" className="font-semibold text-tunnel underline-offset-4 hover:underline">{n("login")}</Link></p>
        </section>
        <section aria-labelledby="apply-h" className="rounded-[28px] p-0 sm:p-8 sm:ring-1 sm:ring-line">
          <h2 id="apply-h" className="mb-6 text-2xl font-extrabold">{t("formTitle")}</h2>
          {open ? <ApplyForm types={types} categories={categories} />
            : <div className="grid gap-4"><p className="text-ink-soft">{t("closedBody")}</p><Link href="/login?next=/sell" className={buttonClass("quiet")}>{n("login")}</Link></div>}
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
