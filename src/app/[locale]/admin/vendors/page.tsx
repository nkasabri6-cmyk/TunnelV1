import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { ReviewForm } from "@/components/admin/review-form";
import { FileList } from "@/components/files/file-list";
import { getCategoryTree } from "@/lib/data/catalog";
import { localName } from "@/lib/domain/localized";
import { isValidIsraeliId } from "@/lib/domain/validation";
import { createClient } from "@/lib/supabase/server";

type App = {
  id: string; created_at: string; legal_entity: string; legal_name: string; tax_id: string; owner_name: string;
  contact_email: string; contact_phone: string; business_types: string[]; category_ids: string[]; service_areas: string[];
  portfolio_urls: string[]; website: string | null; about: string | null; organizations: { name: string; slug: string } | null;
};

export default async function VendorQueue({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("admin");
  const ts = await getTranslations("sell");
  const tb = await getTranslations("businessTypes");
  const tf = await getTranslations("files");
  const format = await getFormatter();
  const supabase = await createClient();
  const { data } = await supabase.from("vendor_applications").select("*, organizations(name,slug)").eq("status", "pending").order("created_at");
  const tree = await getCategoryTree();
  const catName = new Map([...tree.map((top) => [top.id, localName(top, locale)] as const), ...tree.flatMap((top) => top.children.map((c) => [c.id, `${localName(top, locale)} / ${localName(c, locale)}`] as const))]);
  const apps = (data ?? []) as unknown as App[];

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="display text-5xl">{t("vendors")}</h1>
      {apps.length === 0 && <p className="mt-6 text-lg text-ink-soft">{t("queueEmpty")}</p>}
      <ol className="mt-8 grid gap-6">
        {apps.map((a) => (
          <li key={a.id} className="grid gap-8 rounded-[var(--radius-panel)] bg-sheet p-6 ring-1 ring-line lg:grid-cols-[1.5fr_1fr]">
            <div>
              <h2 className="text-2xl font-extrabold">{a.organizations?.name}</h2>
              <p className="text-sm text-ink-soft">{t("submittedAt", { date: format.dateTime(new Date(a.created_at), { dateStyle: "medium", timeStyle: "short" }) })}</p>
              <dl className="mt-5 grid gap-x-6 gap-y-3 text-[0.95rem] sm:grid-cols-[auto_1fr]">
                <dt className="text-ink-soft">{ts("legalName")}</dt><dd>{a.legal_name} · {ts(`entity_${a.legal_entity}`)}</dd>
                <dt className="text-ink-soft">{ts("taxId")}</dt>
                <dd dir="ltr" className="text-start">{a.tax_id} {isValidIsraeliId(a.tax_id) && <span className="ms-2 text-sm text-ok">✓ {t("taxValid")}</span>}</dd>
                <dt className="text-ink-soft">{ts("ownerName")}</dt><dd>{a.owner_name}</dd>
                <dt className="text-ink-soft">{ts("contactEmail")}</dt><dd dir="ltr" className="text-start">{a.contact_email} · {a.contact_phone}</dd>
                <dt className="text-ink-soft">{ts("businessTypes")}</dt><dd>{a.business_types.map((b) => tb(b)).join(", ")}</dd>
                <dt className="text-ink-soft">{ts("categories")}</dt><dd>{a.category_ids.map((id) => catName.get(id) ?? id).join(" · ")}</dd>
                {a.service_areas.length > 0 && (<><dt className="text-ink-soft">{ts("serviceAreas")}</dt><dd>{a.service_areas.join(", ")}</dd></>)}
                {(a.portfolio_urls.length > 0 || a.website) && (
                  <><dt className="text-ink-soft">{ts("portfolio")}</dt>
                  <dd className="grid gap-1" dir="ltr">
                    {[...(a.website ? [a.website] : []), ...a.portfolio_urls].map((u) => (
                      <a key={u} href={u} target="_blank" rel="noopener noreferrer nofollow" className="truncate text-start text-tunnel underline underline-offset-4">{u}</a>
                    ))}
                  </dd></>
                )}
                {a.about && (<><dt className="text-ink-soft">{ts("about")}</dt><dd className="whitespace-pre-line">{a.about}</dd></>)}
              </dl>
              <div className="mt-5">
                <h3 className="mb-2 font-bold">{tf("appDocsTitle")}</h3>
                <FileList entityType="vendor_application" entityId={a.id} emptyText={tf("noAppDocs")} />
              </div>
            </div>
            <ReviewForm appId={a.id} />
          </li>
        ))}
      </ol>
    </div>
  );
}
