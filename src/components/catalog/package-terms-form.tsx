"use client";
import { useActionState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { setPackageTerms, type VerState } from "@/lib/actions/versions";
import type { PackageTerms } from "@/lib/domain/package-terms";
import { Button } from "@/components/ui/button";

const input = "h-11 w-full min-w-0 rounded-[var(--radius-field)] border border-line bg-sheet px-3";

/** What each month of a package includes, minimum period, notice, extras and the (separate) ad budget. */
export function PackageTermsForm({ id, value }: { id: string; value: PackageTerms | null }) {
  const t = useTranslations("packages");
  const [state, run, pending] = useActionState<VerState, FormData>(setPackageTerms, null);
  const [, start] = useTransition();
  const rows = [...(value?.items ?? []), ...Array(Math.max(0, 6 - (value?.items.length ?? 0))).fill({ label: "", qty: "" })].slice(0, 8);
  return (
    <form className="grid gap-4" data-testid="package-form" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); start(async () => { run(fd); }); }}>
      <input type="hidden" name="id" value={id} />
      <fieldset className="grid gap-2">
        <legend className="font-semibold">{t("itemsLegend")}</legend>
        {rows.map((r, i) => (
          <div key={i} className="grid grid-cols-[1fr_6rem] gap-2">
            <input name="item_label" defaultValue={r.label} maxLength={80} aria-label={t("itemLabel", { n: i + 1 })} placeholder={i === 0 ? t("itemExample") : ""} className={input} />
            <input name="item_qty" type="number" min={0} step={0.5} defaultValue={r.qty} aria-label={t("itemQty", { n: i + 1 })} className={input} />
          </div>
        ))}
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2 [&>*]:min-w-0">
        <label className="grid gap-1 font-semibold">{t("minMonths")}<input name="min_months" type="number" min={1} max={24} defaultValue={value?.min_months ?? 1} className={`${input} font-normal`} /></label>
        <label className="grid gap-1 font-semibold">{t("noticeDays")}<input name="notice_days" type="number" min={0} max={90} defaultValue={value?.notice_days ?? 30} className={`${input} font-normal`} /></label>
      </div>
      <label className="grid gap-1 font-semibold">{t("extras")}<textarea name="extras" maxLength={500} rows={2} defaultValue={value?.extras ?? ""} className="w-full rounded-[var(--radius-field)] border border-line bg-sheet p-3 font-normal" /></label>
      <div className="grid gap-3 sm:grid-cols-2 [&>*]:min-w-0">
        <label className="grid gap-1 font-semibold">{t("adBudget")}
          <select name="ad_budget" defaultValue={value?.ad_budget ?? "none"} className={`${input} font-normal`}>
            {(["none", "optional", "required"] as const).map((k) => <option key={k} value={k}>{t(`ad_${k}`)}</option>)}
          </select>
        </label>
        <label className="grid gap-1 font-semibold">{t("adBudgetNote")}<input name="ad_budget_note" maxLength={300} defaultValue={value?.ad_budget_note ?? ""} className={`${input} font-normal`} /></label>
      </div>
      <p className="text-sm text-ink-soft">{t("adSeparate")}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={pending}>{t("save")}</Button>
        {state && <span role="status" className={`text-sm font-semibold ${state.error ? "text-bad" : "text-ok"}`}>{state.error ? t("error") : t("saved")}</span>}
      </div>
    </form>
  );
}
