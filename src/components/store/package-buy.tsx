"use client";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { BriefForm, DraftNote, briefErrors, useBriefDraft, type BriefField } from "@/components/orders/brief-form";
import { Button, buttonClass } from "@/components/ui/button";
import { addPackageToCart } from "@/lib/actions/store";

/**
 * Buy a store bundle at its bundle price: answer the shared questions once, the items go into the cart
 * together, and checkout charges the bundle price while the bundle stays complete.
 */
export function PackageBuy({ pkg, fields, signedIn, loginHref }: { pkg: string; fields: BriefField[]; signedIn: boolean; loginHref: string }) {
  const t = useTranslations("store");
  const [open, setOpen] = useState(false);
  const [brief, setBrief, draftRestored, clearDraft] = useBriefDraft(`package:${pkg}`);
  const [show, setShow] = useState(false);
  const [msg, setMsg] = useState<{ ok?: boolean; error?: string } | null>(null);
  const [pending, start] = useTransition();
  if (!signedIn) return <Link href={loginHref} className={buttonClass("primary")}>{t("buyPackage")}</Link>;
  if (msg?.ok) return (
    <p role="status" className="flex flex-wrap items-center gap-3 rounded-[14px] bg-ok/10 p-3 font-semibold text-ok">
      {t("pkgAdded")} <Link href="/cart" className={buttonClass("primary", "sm")}>{t("toCart")}</Link>
    </p>
  );
  const errs = briefErrors(fields, brief);
  const submit = () => {
    if (errs.length) { setShow(true); setOpen(true); return; }
    start(async () => { const r = await addPackageToCart({ pkg, brief }); if (r?.ok) clearDraft(); setMsg(r); });
  };
  return (
    <div className="grid gap-3" data-testid="package-buy">
      {open && fields.length > 0 && (
        <fieldset className="grid gap-2 rounded-[16px] bg-cream p-4">
          <legend className="sr-only">{t("pkgBriefTitle")}</legend>
          <p className="font-semibold">{t("pkgBriefTitle")}</p>
          {draftRestored && <DraftNote onClear={clearDraft} />}
          <BriefForm fields={fields} value={brief} onChange={setBrief} errors={show ? errs : []} />
        </fieldset>
      )}
      <Button type="button" onClick={() => (!open && fields.length ? setOpen(true) : submit())} disabled={pending} aria-busy={pending}>{t("buyPackage")}</Button>
      {msg?.error && <p role="alert" className="text-sm text-bad">{t.has(`e_${msg.error}`) ? t(`e_${msg.error}`) : t("e_saveFailed")}</p>}
    </div>
  );
}
