"use client";
import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { applyCoupon, savePromotion, type PromoState } from "@/lib/actions/promotions";
import { SubmitButton } from "@/components/ui/submit-button";
import { Notice } from "@/components/ui/notice";

const field = "h-11 w-full rounded-[12px] border border-line bg-paper px-3 text-base";

export function PromotionForm({ orgId, products, today }: { orgId: string; products: { id: string; title: string }[]; today: string }) {
  const t = useTranslations("promo");
  const [state, action] = useActionState<PromoState, FormData>(savePromotion, null);
  const [kind, setKind] = useState<"percent" | "amount">("percent");
  const [scope, setScope] = useState<"all" | "some">("all");
  const [coupon, setCoupon] = useState(false);
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="org_id" value={orgId} />
      <label className="grid gap-1 text-sm font-semibold">{t("name")}<input name="title" required minLength={2} maxLength={80} placeholder={t("namePh")} className={field} /></label>
      <fieldset className="grid gap-2">
        <legend className="text-sm font-semibold">{t("kind")}</legend>
        <div className="flex flex-wrap gap-2">
          {(["percent", "amount"] as const).map((k) => (
            <label key={k} className={`cursor-pointer rounded-full px-4 py-2 text-sm font-semibold ring-1 ${kind === k ? "bg-tunnel text-paper ring-tunnel" : "ring-line"}`}>
              <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="sr-only" />{t(`kind_${k}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="grid gap-1 text-sm font-semibold">{kind === "percent" ? t("valuePercent") : t("valueAmount")}
        <input name="value" type="number" required min={1} max={kind === "percent" ? 90 : 1000000} step={kind === "percent" ? 1 : "0.01"} inputMode="decimal" className={field} /></label>
      <fieldset className="grid gap-2">
        <legend className="text-sm font-semibold">{t("appliesTo")}</legend>
        <div className="flex flex-wrap gap-2">
          {(["all", "some"] as const).map((k) => (
            <label key={k} className={`cursor-pointer rounded-full px-4 py-2 text-sm font-semibold ring-1 ${scope === k ? "bg-tunnel text-paper ring-tunnel" : "ring-line"}`}>
              <input type="radio" name="scope" value={k} checked={scope === k} onChange={() => setScope(k)} className="sr-only" />{t(`scope_${k}`)}
            </label>
          ))}
        </div>
        {scope === "some" && (
          <ul className="grid gap-1.5 rounded-[12px] bg-canvas p-3">
            {products.map((p) => <li key={p.id}><label className="flex items-center gap-2"><input type="checkbox" name="offering_ids" value={p.id} className="size-5 accent-[var(--color-tunnel)]" />{p.title}</label></li>)}
          </ul>
        )}
      </fieldset>
      <label className="flex items-center gap-3 font-semibold"><input type="checkbox" checked={coupon} onChange={(e) => setCoupon(e.target.checked)} className="size-5 accent-[var(--color-tunnel)]" />{t("useCode")}</label>
      {coupon && <label className="grid gap-1 text-sm font-semibold">{t("code")}<input name="code" required pattern="[A-Za-z0-9_\-]{3,24}" maxLength={24} dir="ltr" placeholder="WELCOME10" className={field} />
        <span className="font-normal text-ink-soft">{t("codeHint")}</span></label>}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1 text-sm font-semibold">{t("starts")}<input name="starts_at" type="date" required defaultValue={today} className={field} /></label>
        <label className="grid gap-1 text-sm font-semibold">{t("ends")}<input name="ends_at" type="date" className={field} /></label>
        <label className="grid gap-1 text-sm font-semibold">{t("minOrder")}<input name="min_subtotal" type="number" min={0} step="1" inputMode="numeric" className={field} /></label>
        <label className="grid gap-1 text-sm font-semibold">{t("maxUses")}<input name="max_uses" type="number" min={1} step="1" inputMode="numeric" className={field} /></label>
      </div>
      <p className="text-sm text-ink-soft">{t("note")}</p>
      <div><SubmitButton>{t("create")}</SubmitButton></div>
      {state?.ok && <Notice tone="ok">{t("created")}</Notice>}
      {state?.error && <Notice tone="bad">{t(`err_${state.error}`)}</Notice>}
    </form>
  );
}

export function CouponForm({ vendor, code, vendorName }: { vendor: string; code: string | null; vendorName: string }) {
  const t = useTranslations("promo");
  const [state, action] = useActionState<PromoState, FormData>(applyCoupon, null);
  return (
    <form action={action} className="mt-3 flex flex-wrap items-center gap-2">
      <input type="hidden" name="vendor" value={vendor} />
      {code ? (
        <>
          <span className="rounded-full bg-ok/10 px-3 py-1 text-sm font-bold text-ok" dir="ltr">{code}</span>
          <input type="hidden" name="code" value="" />
          <SubmitButton size="sm" variant="ghost">{t("removeCode")}</SubmitButton>
        </>
      ) : (
        <>
          <input name="code" maxLength={24} dir="ltr" placeholder={t("couponPh")} aria-label={`${t("coupon")}: ${vendorName}`} className="h-10 min-w-0 flex-1 rounded-[10px] border border-line bg-paper px-3 text-base" />
          <SubmitButton size="sm" variant="quiet">{t("applyCode")}</SubmitButton>
        </>
      )}
      {state?.error && <span role="alert" className="w-full text-sm font-semibold text-bad">{t("err_invalidCoupon")}</span>}
    </form>
  );
}
