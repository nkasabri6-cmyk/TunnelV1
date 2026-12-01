import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { RfqForm } from "@/components/orders/rfq-form";
import type { BriefField } from "@/components/orders/brief-form";
import { getCategoryTree } from "@/lib/data/catalog";
import { localName } from "@/lib/domain/localized";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f-]{36}$/;

export default async function NewRequest({ params, searchParams }: { params: Promise<{ locale: Locale; org: string }>; searchParams: Promise<Record<string, string>> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  if (!can("orders.purchase")) notFound();
  const sp = await searchParams;
  const t = await getTranslations("orders");
  const tree = await getCategoryTree();
  const categories = tree.flatMap((top) => top.children.map((c) => ({ id: c.id, label: `${localName(top, locale)} / ${localName(c, locale)}` })));
  const supabase = await createClient();
  let offeringId: string | null = null; let vendor: { id: string; name: string } | null = null; let extra: BriefField[] = [];
  let categoryId = UUID.test(sp.category ?? "") && categories.some((c) => c.id === sp.category) ? sp.category : categories[0].id;
  if (UUID.test(sp.offering ?? "")) {
    const { data: f } = await supabase.from("offerings").select("id,org_id,category_id,brief_fields").eq("id", sp.offering).eq("status", "published").maybeSingle();
    if (f) { offeringId = f.id; categoryId = f.category_id; extra = (f.brief_fields ?? []) as BriefField[]; }
  }
  if (UUID.test(sp.vendor ?? "")) {
    const { data: n } = await supabase.rpc("org_display_names", { p_ids: [sp.vendor] });
    const v = (n as { id: string; name: string }[] | null)?.[0];
    if (v && v.id !== ws.id) vendor = v;
  }
  const { data: tpl } = await supabase.rpc("brief_for_category", { p_category: categoryId });
  const fields = [...(((tpl as { fields?: BriefField[] }) ?? {}).fields ?? []), ...extra];

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="display text-5xl text-tunnel">{t("newRfq")}</h1>
      <p className="mb-8 mt-3 text-ink-soft">{t("rfqIntro")}</p>
      <RfqForm key={categoryId} orgId={ws.id} orgSlug={ws.slug} categories={categories} categoryId={categoryId} offeringId={offeringId} vendor={vendor} fields={fields} />
    </div>
  );
}
