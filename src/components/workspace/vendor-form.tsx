"use client";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { submitVendorApplication, type FormState } from "@/lib/actions/workspace";
import { BUSINESS_TYPES, LEGAL_ENTITIES } from "@/lib/domain/validation";
import { ChipGroup, SelectField, TextArea, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { Notice } from "@/components/ui/notice";

export type VendorDefaults = Partial<{
  legal_entity: string; legal_name: string; tax_id: string; owner_name: string; contact_email: string; contact_phone: string;
  business_types: string[]; category_ids: string[]; service_areas: string[]; portfolio_urls: string[]; website: string | null; about: string | null;
}>;

export function VendorForm({
  orgId, categories, defaults, termsVersion, resubmit,
}: {
  orgId: string; categories: { id: string; label: string; group: string }[]; defaults: VendorDefaults; termsVersion: string; resubmit: boolean;
}) {
  const t = useTranslations("sell");
  const tb = useTranslations("businessTypes");
  const te = useTranslations("errors");
  const [state, action] = useActionState<FormState, FormData>(submitVendorApplication, null);
  const err = (k: string) => (state?.fields?.[k] ? te(state.fields[k]) : null);
  if (state?.ok) return <Notice tone="ok">{t("submitted")}</Notice>;

  const groups = [...new Set(categories.map((c) => c.group))];
  return (
    <form action={action} className="grid gap-12">
      <input type="hidden" name="org_id" value={orgId} />
      {state?.error && <Notice tone="bad">{te(state.error)}</Notice>}

      <fieldset className="grid gap-5">
        <legend className="mb-4 text-2xl font-extrabold">{t("sectionBusiness")}</legend>
        <div className="grid gap-5 sm:grid-cols-2">
          <SelectField name="legal_entity" label={t("legalEntity")} defaultValue={defaults.legal_entity ?? "licensed_dealer"} error={err("legal_entity")}>
            {LEGAL_ENTITIES.map((e) => <option key={e} value={e}>{t(`entity_${e}`)}</option>)}
          </SelectField>
          <TextField name="tax_id" label={t("taxId")} hint={t("taxIdHint")} inputMode="numeric" dir="ltr" required pattern="[0-9\- ]{8,11}" defaultValue={defaults.tax_id} error={err("tax_id")} />
          <TextField name="legal_name" label={t("legalName")} required defaultValue={defaults.legal_name} error={err("legal_name")} />
          <TextField name="owner_name" label={t("ownerName")} required defaultValue={defaults.owner_name} error={err("owner_name")} autoComplete="name" />
          <TextField name="contact_email" type="email" label={t("contactEmail")} required dir="ltr" defaultValue={defaults.contact_email} error={err("contact_email")} autoComplete="email" />
          <TextField name="contact_phone" type="tel" label={t("contactPhone")} required dir="ltr" defaultValue={defaults.contact_phone} error={err("contact_phone")} autoComplete="tel" />
        </div>
      </fieldset>

      <fieldset className="grid gap-7">
        <legend className="mb-4 text-2xl font-extrabold">{t("sectionWork")}</legend>
        <ChipGroup name="business_types" legend={t("businessTypes")} defaultValue={defaults.business_types ?? []}
          options={BUSINESS_TYPES.filter((b) => b !== "customer").map((b) => ({ value: b, label: tb(b) }))} error={err("business_types")} />
        <div className="grid gap-5">
          <p className="text-[0.92rem] font-semibold">{t("categories")}</p>
          {err("category_ids") && <p className="-mt-3 text-sm font-medium text-bad">{err("category_ids")}</p>}
          {groups.map((g) => (
            <ChipGroup key={g} name="category_ids" legend={<span className="text-ink-soft">{g}</span>} defaultValue={defaults.category_ids ?? []}
              options={categories.filter((c) => c.group === g).map((c) => ({ value: c.id, label: c.label }))} />
          ))}
        </div>
        <TextArea name="service_areas" label={t("serviceAreas")} hint={t("serviceAreasHint")} rows={3} defaultValue={(defaults.service_areas ?? []).join("\n")} />
      </fieldset>

      <fieldset className="grid gap-5">
        <legend className="mb-4 text-2xl font-extrabold">{t("sectionLinks")}</legend>
        <TextArea name="portfolio_urls" label={t("portfolio")} hint={t("portfolioHint")} rows={3} dir="ltr" defaultValue={(defaults.portfolio_urls ?? []).join("\n")} error={err("portfolio_urls")} />
        <TextField name="website" type="url" label={t("website")} dir="ltr" placeholder="https://" defaultValue={defaults.website ?? ""} error={err("website")} />
        <TextArea name="about" label={t("about")} rows={5} maxLength={2000} defaultValue={defaults.about ?? ""} />
      </fieldset>

      <div className="grid gap-5 border-t-2 border-ink pt-8">
        <label className="flex items-start gap-3">
          <input type="checkbox" name="accept_terms" required className="mt-1 size-5 accent-tunnel" />
          <span>
            {t("acceptTerms", { version: termsVersion })}{" "}
            <Link href="/legal/vendor_agreement" target="_blank" className="font-semibold text-tunnel underline underline-offset-4">{t("agreementLink")}</Link>
          </span>
        </label>
        {err("accept_terms") && <p className="text-sm font-medium text-bad">{err("accept_terms")}</p>}
        <SubmitButton className="justify-self-start">{resubmit ? t("resubmit") : t("submit")}</SubmitButton>
      </div>
    </form>
  );
}
