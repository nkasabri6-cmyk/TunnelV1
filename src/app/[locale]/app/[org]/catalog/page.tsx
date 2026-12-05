import { getLocale, getTranslations, setRequestLocale } from "next-intl/server";
import { CatalogImport } from "@/components/catalog/catalog-import";
import { CatalogTable } from "@/components/catalog/catalog-table";
import type { Locale } from "@/i18n/routing";
import { Notice } from "@/components/ui/notice";
import { SubmitButton } from "@/components/ui/submit-button";
import { createFromPreset } from "@/lib/actions/catalog";
import { PRESETS } from "@/lib/domain/presets";
import { shekel } from "@/lib/domain/pricing";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export default async function CatalogPage({ params }: { params: Promise<{ locale: Locale; org: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  const t = await getTranslations("catalog");
  if (!can("catalog.manage")) return <Notice tone="warn">{t("noAccess")}</Notice>;
  const supabase = await createClient();
  const { data: items } = await supabase.from("offerings").select("id,title,status,price_from,kind,updated_at,slug").eq("org_id", ws.id).order("updated_at", { ascending: false });
  const loc = (await getLocale()) as Locale;
  // M59: repeat-order days per product (absent before that migration)
  const reorderOn = !(await supabase.from("offerings").select("reorder_days").limit(1)).error;

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="display text-5xl text-tunnel">{t("title_page")}</h1>
      <p className="mt-3 max-w-[62ch] text-ink-soft">{t("intro")}</p>
      {ws.vendor_status !== "approved" && <div className="mt-6"><Notice tone="warn">{t("notApproved")}</Notice></div>}

      {(items?.length ?? 0) > 0 && (
        <CatalogTable reorder={reorderOn} orgId={ws.id} orgSlug={ws.slug} items={items!.map((i) => ({ id: i.id, title: i.title, status: i.status, quote: i.price_from === null, price: i.price_from !== null ? shekel(i.price_from, loc) : null }))} />
      )}

      <section className="mt-12">
        <h2 className="text-2xl font-extrabold">{(items?.length ?? 0) ? t("addMore") : t("startFrom")}</h2>
        <p className="mt-1 text-ink-soft">{t("presetsHint")}</p>
        <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {PRESETS.map((p) => (
            <li key={p.key}>
              <form action={createFromPreset} className="h-full">
                <input type="hidden" name="org_id" value={ws.id} /><input type="hidden" name="org_slug" value={ws.slug} /><input type="hidden" name="preset" value={p.key} />
                <SubmitButton variant="quiet" className="h-full min-h-16 w-full justify-start rounded-[var(--radius-panel)] px-5 py-4 text-start text-base">
                  <span className="grid">
                    <span className="font-bold">{p.title[locale]}</span>
                    <span className="text-sm font-normal text-ink-soft">{t(`mode_${p.config.pricing.mode}`)} · {t(`unit_${p.config.pricing.unit}`)}</span>
                  </span>
                </SubmitButton>
              </form>
            </li>
          ))}
        </ul>
      </section>
      <CatalogImport orgId={ws.id} templates={PRESETS.map((p) => ({ key: p.key, title: p.title[locale] }))} />
    </div>
  );
}
