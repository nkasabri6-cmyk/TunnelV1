import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { OfferingEditor } from "@/components/catalog/offering-editor";
import { Configurator } from "@/components/catalog/configurator";
import { PRESETS } from "@/lib/domain/presets";
import { offeringConfigSchema } from "@/lib/domain/pricing";

/** DEVELOPMENT ONLY: renders catalog components with template data for visual/RTL review. 404 in production. */
export default async function DevCatalog({ params, searchParams }: { params: Promise<{ locale: Locale }>; searchParams: Promise<{ p?: string; v?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const { locale } = await params;
  setRequestLocale(locale);
  const { p = "business_cards", v = "editor" } = await searchParams;
  const preset = PRESETS.find((x) => x.key === p) ?? PRESETS[0];
  const config = offeringConfigSchema.parse(preset.config);
  return (
    <main className="px-5 py-8 sm:px-10">
      <p className="mb-6 rounded bg-warn/10 p-2 text-sm text-warn">DEV PREVIEW — template data, not real</p>
      {v === "editor" ? (
        <OfferingEditor orgSlug="dev" status="draft" vendorApproved={false} vatExempt={false}
          categories={[{ id: "00000000-0000-4000-8000-000000000000", label: "דפוס / כרטיסי ביקור" }]}
          initial={{ id: "00000000-0000-4000-8000-000000000001", title: preset.title[locale], slug: preset.key.replace(/_/g, "-"), summary: "", description: "",
            category_id: "00000000-0000-4000-8000-000000000000", kind: preset.kind, lead_time_days: preset.lead,
            fulfillment: { pickup: true, shipping: true, digital: false }, shipping_fee: 3500, translations: {}, config }} />
      ) : (
        <div className="mx-auto max-w-md rounded-[var(--radius-panel)] bg-sheet p-6 ring-1 ring-line">
          <h1 className="mb-5 text-2xl font-extrabold">{preset.title[locale]}</h1>
          <Configurator config={config} leadDays={preset.lead} vatExempt={false} />
        </div>
      )}
    </main>
  );
}
