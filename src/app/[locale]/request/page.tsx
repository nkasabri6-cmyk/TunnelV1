import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { RfqForm } from "@/components/orders/rfq-form";
import type { BriefField } from "@/components/orders/brief-form";
import { SubmitButton } from "@/components/ui/submit-button";
import { createPersonalWorkspace } from "@/lib/actions/customer";
import { buyerWorkspaces } from "@/lib/data/customer";
import { getCategoryTree } from "@/lib/data/catalog";
import { localName } from "@/lib/domain/localized";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { robots: { index: false } };
const UUID = /^[0-9a-f-]{36}$/;

/** "Request a quote" inside the customer app (the business screens keep their own form for B2B purchasing). */
export default async function RequestQuote({ params, searchParams }: { params: Promise<{ locale: Locale }>; searchParams: Promise<Record<string, string>> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const qs = new URLSearchParams(Object.entries(sp).filter(([k, v]) => ["offering", "vendor", "category"].includes(k) && UUID.test(v))).toString();
  await requireProfile(locale, `/request${qs ? `?${qs}` : ""}`);
  const [t, ta, tq, tree, mine] = await Promise.all([getTranslations("orders"), getTranslations("app"), getTranslations("quotes"), getCategoryTree(), buyerWorkspaces()]);
  const ws = mine[0];

  if (!ws) {
    return (
      <>
        <SiteHeader />
        <main id="main" className="mx-auto max-w-xl px-5 pt-8 pb-24 sm:px-8">
          <h1 className="text-[clamp(1.8rem,5vw,2.4rem)] font-extrabold leading-tight tracking-[-0.01em]">{t("newRfq")}</h1>
          <form action={createPersonalWorkspace} className="mt-6 grid gap-3 rounded-[20px] bg-cream p-5">
            <input type="hidden" name="next" value={`/request${qs ? `?${qs}` : ""}`} />
            <p className="text-ink-soft">{ta("personalNote")}</p>
            <div><SubmitButton>{ta("continueOrder")}</SubmitButton></div>
          </form>
        </main>
      </>
    );
  }

  const categories = tree.flatMap((top) => top.children.map((c) => ({ id: c.id, label: `${localName(top, locale)} / ${localName(c, locale)}` })));
  const supabase = await createClient();
  let offeringId: string | null = null; let vendor: { id: string; name: string } | null = null; let extra: BriefField[] = [];
  let categoryId = UUID.test(sp.category ?? "") && categories.some((c) => c.id === sp.category) ? sp.category : categories[0].id;
  if (UUID.test(sp.offering ?? "")) {
    const { data: f } = await supabase.from("offerings").select("id,org_id,category_id,brief_fields").eq("id", sp.offering).eq("status", "published").maybeSingle();
    if (f) { offeringId = f.id; categoryId = f.category_id; extra = (f.brief_fields ?? []) as BriefField[]; }
  }
  if (UUID.test(sp.vendor ?? "")) {
    const { data: cards } = await supabase.rpc("vendor_cards", { p_ids: [sp.vendor] });
    const v = (cards as { id: string; name: string }[] | null)?.[0];
    if (v && !mine.some((w) => w.id === v.id)) vendor = { id: v.id, name: v.name };
  }
  const { data: tpl } = await supabase.rpc("brief_for_category", { p_category: categoryId });
  const fields = [...(((tpl as { fields?: BriefField[] }) ?? {}).fields ?? []), ...extra];

  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-2xl px-5 pt-6 pb-24 sm:px-8">
        <h1 className="text-[clamp(1.8rem,5vw,2.4rem)] font-extrabold leading-tight tracking-[-0.01em]">{t("newRfq")}</h1>
        <p className="mt-2 mb-6 text-ink-soft">{tq("intro")}</p>
        <div className="rounded-[24px] bg-paper p-5 shadow-[var(--shadow-card)] ring-1 ring-line sm:p-6">
          <RfqForm key={categoryId} customer orgId={ws.id} orgSlug={ws.slug} categories={categories} categoryId={categoryId} offeringId={offeringId} vendor={vendor} fields={fields} />
        </div>
      </main>
    </>
  );
}
