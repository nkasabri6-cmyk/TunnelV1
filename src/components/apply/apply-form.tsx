"use client";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { submitApplication, type ApplyState } from "@/lib/actions/applications";
import { SelectField, TextArea, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { Notice } from "@/components/ui/notice";

type Opt = { value: string; label: string };

/** Choice chips that post as checkboxes (keyboard accessible, no JavaScript needed to submit). */
function Chips({ name, legend, options, picked, hint }: { name: string; legend: string; options: Opt[]; picked: string[]; hint?: string }) {
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 font-semibold">{legend}</legend>
      {hint && <p className="-mt-1 mb-1 text-sm text-ink-soft">{hint}</p>}
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label key={o.value} className="cursor-pointer">
            <input type="checkbox" name={name} value={o.value} defaultChecked={picked.includes(o.value)} className="peer sr-only" />
            <span className="inline-flex h-10 items-center rounded-full px-4 text-[0.95rem] ring-1 ring-line transition-colors peer-checked:bg-ink peer-checked:text-paper peer-checked:ring-ink peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-tunnel hover:ring-ink">
              {o.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function ApplyForm({ types, categories }: { types: Opt[]; categories: Opt[] }) {
  const t = useTranslations("apply");
  const ts = useTranslations("sell");
  const ta = useTranslations("auth");
  const te = useTranslations("errors");
  const [state, action] = useActionState<ApplyState, FormData>(submitApplication, null);
  if (state?.done) {
    return (
      <div role="status" className="grid gap-3 rounded-[24px] bg-cream p-7">
        <h2 className="text-2xl font-extrabold">{t("doneTitle")}</h2>
        <p className="text-ink-soft">{t("doneBody")}</p>
        <Link href="/" className="font-semibold text-tunnel underline-offset-4 hover:underline">{t("backHome")}</Link>
      </div>
    );
  }
  const v = (state?.values ?? {}) as Record<string, string & string[]>;
  const own = ["chooseType", "chooseCategory", "termsRequired"];
  return (
    <form action={action} key={state?.error ? JSON.stringify(state) : "form"} className="grid gap-6">
      {state?.error && <Notice tone="bad">{own.includes(state.error) ? (state.error === "termsRequired" ? ta("termsRequired") : t(state.error)) : te(state.error)}</Notice>}
      <div aria-hidden className="absolute -start-[9999px] h-0 w-0 overflow-hidden">
        <label>Company site<input name="company_site" tabIndex={-1} autoComplete="off" /></label>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField name="business_name" label={t("businessName")} defaultValue={v.business_name} required minLength={2} maxLength={120} />
        <TextField name="contact_name" label={t("contactName")} defaultValue={v.contact_name} autoComplete="name" required minLength={2} maxLength={120} />
        <TextField name="email" type="email" label={ta("email")} defaultValue={v.email} autoComplete="email" required dir="ltr" />
        <TextField name="phone" type="tel" label={ta("phone")} defaultValue={v.phone} autoComplete="tel" inputMode="tel" required dir="ltr" />
      </div>
      <Chips name="business_types" legend={t("whatYouDo")} options={types} picked={v.business_types ?? []} hint={t("upToFive")} />
      <Chips name="category_ids" legend={t("whatYouSell")} options={categories} picked={v.category_ids ?? []} />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField name="legal_entity" label={ts("legalEntity")} defaultValue={v.legal_entity || "licensed_dealer"}>
          {["exempt_dealer", "licensed_dealer", "company", "nonprofit", "other"].map((e) => <option key={e} value={e}>{ts(`entity_${e}`)}</option>)}
        </SelectField>
        <TextField name="tax_id" label={ts("taxId")} defaultValue={v.tax_id} inputMode="numeric" required dir="ltr" maxLength={9} />
        <TextField name="area" label={t("area")} defaultValue={v.area} hint={t("areaHint")} maxLength={80} />
        <TextField name="website" type="url" label={t("website")} defaultValue={v.website} placeholder="https://" dir="ltr" />
      </div>
      <TextArea name="about" label={t("about")} defaultValue={v.about} rows={4} maxLength={2000} hint={t("aboutHint")} />
      <label className="flex items-start gap-3 text-[0.95rem]">
        <input type="checkbox" name="terms" required className="mt-1 size-5 shrink-0 accent-[var(--color-tunnel)]" />
        <span>{ta.rich("termsAgree", { terms: (c) => <Link href="/legal/vendor_agreement" className="font-semibold underline">{c}</Link>, privacy: (c) => <Link href="/legal/privacy" className="font-semibold underline">{c}</Link> })}</span>
      </label>
      <SubmitButton size="lg" className="w-full sm:w-auto sm:justify-self-start">{t("submit")}</SubmitButton>
    </form>
  );
}
