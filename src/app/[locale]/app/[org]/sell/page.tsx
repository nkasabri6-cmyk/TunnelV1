import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { Notice, StatusPill } from "@/components/ui/notice";
import { VendorForm, type VendorDefaults } from "@/components/workspace/vendor-form";
import { getCategoryTree } from "@/lib/data/catalog";
import { localName } from "@/lib/domain/localized";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export default async function SellPage({ params }: { params: Promise<{ locale: Locale; org: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { profile, ws, can } = await requireWorkspace(locale, org);
  const t = await getTranslations("sell");
  const tv = await getTranslations("vendorStatus");
  if (!can("vendor.manage")) return <Notice tone="warn">{t("noAccess")}</Notice>;

  const supabase = await createClient();
  const [{ data: app }, { data: terms }, tree] = await Promise.all([
    supabase.from("vendor_applications").select("*").eq("org_id", ws.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("terms_versions").select("version").eq("doc_key", "vendor_agreement").eq("is_current", true).single(),
    getCategoryTree(),
  ]);
  const categories = tree.flatMap((top) => top.children.map((c) => ({ id: c.id, label: localName(c, locale), group: localName(top, locale) })));
  const status = ws.vendor_status;
  const showForm = status === "none" || status === "needs_info" || status === "rejected";
  const defaults: VendorDefaults = app ?? { contact_email: profile.email, owner_name: profile.full_name ?? "", legal_name: ws.name, business_types: ws.business_types.filter((b) => b !== "customer") };

  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="display text-5xl text-tunnel">{t("title")}</h1>
      <p className="mt-3 max-w-[60ch] text-ink-soft">{t("intro")}</p>

      {status !== "none" && (
        <section className="mt-8 grid gap-3 rounded-[var(--radius-panel)] bg-sheet p-6 ring-1 ring-line">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-semibold">{t("statusTitle")}</h2>
            <StatusPill status={status}>{tv(status)}</StatusPill>
          </div>
          {status === "approved" && <p>{t("approvedBody")}</p>}
          {status === "rejected" && <p>{t("rejectedBody")}</p>}
          {status === "suspended" && <p>{t("suspendedBody")}</p>}
          {app?.review_note && (status === "needs_info" || status === "rejected") && (
            <Notice tone="warn"><strong>{t("reviewNote")}:</strong> {app.review_note}<br />{t("fix")}</Notice>
          )}
        </section>
      )}

      {showForm && (
        <div className="mt-12">
          <VendorForm orgId={ws.id} categories={categories} defaults={defaults} termsVersion={terms?.version ?? "—"} resubmit={status !== "none"} />
        </div>
      )}
    </div>
  );
}
