import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { CampaignReview } from "@/components/outdoor/campaign-review";
import { SubmitButton } from "@/components/ui/submit-button";
import { createPersonalWorkspace } from "@/lib/actions/customer";
import { hasOutdoor } from "@/lib/data/features";
import { getPublicRules, getPublicSites, getSiteTypes } from "@/lib/data/outdoor";
import { can, getMyWorkspaces, getUser } from "@/lib/session";

export const metadata: Metadata = { robots: { index: false } };

export default async function CampaignPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!(await hasOutdoor())) notFound();
  const t = await getTranslations("outdoor");
  const user = await getUser();
  const [sites, types, rules, ws] = await Promise.all([getPublicSites(), getSiteTypes(), getPublicRules(), user ? getMyWorkspaces() : Promise.resolve([])]);
  const buyers = ws.filter((w) => can(w, "orders.purchase") && !w.business_types.includes("outdoor_media")).map((w) => ({ id: w.id, name: w.name }));
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-[1240px] px-4 pb-24 pt-8 sm:px-8">
        <h1 className="mb-6 text-[clamp(1.8rem,5vw,2.4rem)] font-extrabold leading-tight tracking-[-0.01em]">{t("campaignTitle")}</h1>
        <CampaignReview sites={sites} types={types} rules={rules} buyers={buyers} signedIn={!!user} loginHref="/login?next=/outdoor/campaign"
          needWorkspace={<form action={createPersonalWorkspace}><input type="hidden" name="next" value="/outdoor/campaign" /><SubmitButton size="lg" className="w-full">{t("startOrdering")}</SubmitButton></form>} />
      </main>
    </>
  );
}
