"use client";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { saveVariant, setStock, type InvState } from "@/lib/actions/inventory";

const control = "h-11 rounded-[12px] border border-line bg-paper px-3";
type Opt = { key: string; label: string; choices: { value: string; label: string }[] };

function Status({ s }: { s: InvState }) {
  const t = useTranslations("inventory");
  if (!s) return null;
  return <span role="status" className={`text-sm font-semibold ${s.error ? "text-bad" : "text-ok"}`}>{s.error ? t(`e_${s.error}`) : t("saved")}</span>;
}

export function StockForm({ id, stock }: { id: string; stock: number | null }) {
  const t = useTranslations("inventory");
  const [s, run, pending] = useActionState<InvState, FormData>(setStock, null);
  return (
    <form action={run} className="flex flex-wrap items-end gap-3" data-testid="stock-form">
      <input type="hidden" name="id" value={id} />
      <label className="grid gap-1 text-sm font-semibold">{t("stock")}
        <input name="stock" type="number" min={0} step={1} defaultValue={stock ?? ""} placeholder={t("untracked")} className={`${control} w-40`} dir="ltr" /></label>
      <button disabled={pending} className="h-11 rounded-full bg-ink px-5 font-semibold text-paper disabled:opacity-50">{t("saveStock")}</button>
      <Status s={s} />
    </form>
  );
}

export function VariantForm({ offering, options }: { offering: string; options: Opt[] }) {
  const t = useTranslations("inventory");
  const [s, run, pending] = useActionState<InvState, FormData>(saveVariant, null);
  return (
    <form action={run} className="grid gap-3 rounded-[16px] bg-cream p-4" data-testid="variant-form">
      <input type="hidden" name="offering" value={offering} />
      <div className="flex flex-wrap gap-3">
        {options.map((o) => (
          <label key={o.key} className="grid gap-1 text-sm font-semibold">{o.label}
            <select name={`opt:${o.key}`} className={control} defaultValue=""><option value="">{t("any")}</option>
              {o.choices.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></label>
        ))}
        <label className="grid gap-1 text-sm font-semibold">{t("sku")}<input name="sku" maxLength={60} className={`${control} w-36`} dir="ltr" /></label>
        <label className="grid gap-1 text-sm font-semibold">{t("stock")}<input name="stock" type="number" min={0} step={1} placeholder={t("untracked")} className={`${control} w-32`} dir="ltr" /></label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={pending} className="h-11 rounded-full bg-ink px-5 font-semibold text-paper disabled:opacity-50">{t("saveVariant")}</button>
        <Status s={s} />
      </div>
      <p className="text-xs text-ink-soft">{t("variantHint")}</p>
    </form>
  );
}
