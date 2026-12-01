import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { OfferingEditor } from "@/components/catalog/offering-editor";
import { buttonClass } from "@/components/ui/button";
import { deleteOffering } from "@/lib/actions/catalog";
import { getCategoryTree } from "@/lib/data/catalog";
import { localName } from "@/lib/domain/localized";
import { offeringConfigSchema } from "@/lib/domain/pricing";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export default async function EditOffering({ params }: { params: Promise<{ locale: Locale; org: string; id: string }> }) {
  const { locale, org, id } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  if (!can("catalog.manage") || !/^[0-9a-f-]{36}$/.test(id)) notFound();
  const supabase = await createClient();
  const { data: f } = await supabase.from("offerings").select("*").eq("id", id).eq("org_id", ws.id).maybeSingle();
  if (!f) notFound();
  const { data: orgRow } = await supabase.from("organizations").select("vat_exempt").eq("id", ws.id).single();
  const t = await getTranslations("catalog");
  const tree = await getCategoryTree();
  const categories = tree.flatMap((top) => top.children.map((c) => ({ id: c.id, label: `${localName(top, locale)} / ${localName(c, locale)}` })));
  const cfg = offeringConfigSchema.parse(f.config);

  return (
    <div className="mx-auto max-w-[1400px]">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
        <Link href={`/app/${ws.slug}/catalog`} className="text-sm font-semibold text-tunnel hover:underline">← {t("title_page")}</Link>
        <span className="flex gap-2">
          {f.status === "published" && ws.vendor_status === "approved" && (
            <Link href={`/v/${ws.slug}/${f.slug}`} className={buttonClass("ghost", "sm")} target="_blank">{t("viewPublic")}</Link>
          )}
          {f.status === "draft" && (
            <form action={deleteOffering}><input type="hidden" name="id" value={f.id} /><input type="hidden" name="org_slug" value={ws.slug} />
              <button className={buttonClass("danger", "sm")}>{t("deleteDraft")}</button></form>
          )}
        </span>
      </div>
      <OfferingEditor
        orgSlug={ws.slug}
        status={f.status}
        vendorApproved={ws.vendor_status === "approved"}
        vatExempt={!!orgRow?.vat_exempt}
        categories={categories}
        initial={{
          id: f.id, title: f.title, slug: f.slug, summary: f.summary ?? "", description: f.description ?? "", category_id: f.category_id,
          kind: f.kind, lead_time_days: f.lead_time_days, fulfillment: { pickup: true, shipping: false, digital: false, ...f.fulfillment },
          shipping_fee: f.shipping_fee, translations: f.translations ?? {}, config: cfg,
        }}
      />
    </div>
  );
}
