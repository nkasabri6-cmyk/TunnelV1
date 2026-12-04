import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { TextArea, TextField } from "@/components/ui/field";
import { CampaignForm } from "@/components/campaigns/form";
import { createCampaign } from "@/lib/actions/campaigns";
import { getCategoryTree } from "@/lib/data/catalog";
import { localName } from "@/lib/domain/localized";
import { categoryArt } from "@/lib/media";
import { hasCampaigns } from "@/lib/data/features";
import { getMyWorkspaces, requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { robots: { index: false } };
// the usual building blocks of a campaign, offered first
const COMMON = ["graphic-design", "photography", "video-production", "print", "billboards", "signage", "social-media", "digital-marketing", "events", "web-digital"];

export default async function NewCampaign({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireProfile(locale, "/campaigns/new");
  if (!(await hasCampaigns())) notFound();
  const [t, tree, ws] = await Promise.all([getTranslations("campaigns"), getCategoryTree(), getMyWorkspaces()]);
  const tops = [...COMMON.map((s) => tree.find((c) => c.slug === s)).filter((c): c is (typeof tree)[number] => !!c), ...tree.filter((c) => !COMMON.includes(c.slug))];
  const buyers = ws.filter((w) => w.permissions.includes("*") || w.permissions.includes("orders.purchase"));
  const supabase = await createClient();
  const business = buyers.filter((w) => w.business_types.some((b) => b !== "customer"));
  const { data: projects } = business.length ? await supabase.from("projects").select("id, title, org_id").in("org_id", business.map((w) => w.id)).neq("status", "cancelled").order("created_at", { ascending: false }).limit(50) : { data: [] };
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-[900px] px-5 pt-8 pb-24 sm:px-8">
        <h1 className="text-[clamp(1.8rem,5vw,2.4rem)] font-extrabold">{t("new")}</h1>
        <p className="mt-1 max-w-[60ch] text-ink-soft">{t("sub")}</p>
        <CampaignForm action={createCampaign} submit={t("create")} className="mt-8 grid gap-5" testId="campaign-form">
          {buyers.length > 1 ? (
            <label className="grid gap-1.5 font-semibold">{t("workspace")}
              <select name="org" className="h-11 rounded-[var(--radius-field)] border border-line bg-sheet px-3 font-normal">{buyers.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
          ) : <input type="hidden" name="org" value={buyers[0]?.id ?? ""} />}
          <TextField name="name" label={t("name")} required minLength={2} maxLength={80} />
          <TextArea name="goal" label={t("goal")} hint={t("goalHint")} maxLength={1000} rows={3} />
          <div className="grid gap-3 sm:grid-cols-3">
            <TextField name="budget" type="number" min="0" step="1" label={t("budget")} />
            <TextField name="starts" type="date" label={t("starts")} />
            <TextField name="ends" type="date" label={t("ends")} />
          </div>
          {(projects ?? []).length > 0 && (
            <label className="grid gap-1.5 font-semibold">{t("project")}
              <select name="project" className="h-11 rounded-[var(--radius-field)] border border-line bg-sheet px-3 font-normal"><option value="">{t("noProject")}</option>{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
          )}
          <fieldset>
            <legend className="font-semibold">{t("services")}</legend>
            <p className="text-sm text-ink-soft">{t("servicesHint")}</p>
            <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {tops.map((c) => (
                <li key={c.id}>
                  <label className="group grid cursor-pointer gap-2 rounded-[18px] p-2 ring-1 ring-line has-[:checked]:bg-tunnel-tint has-[:checked]:ring-2 has-[:checked]:ring-tunnel has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-tunnel">
                    <input type="checkbox" name="category" value={c.id} className="sr-only" />
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={categoryArt(c.slug)} alt="" className="aspect-[4/3] w-full rounded-[12px] bg-cream object-contain p-1" />
                    <span className="px-1 pb-1 text-sm font-semibold leading-tight">{localName(c, locale)}</span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        </CampaignForm>
      </main>
    </>
  );
}
