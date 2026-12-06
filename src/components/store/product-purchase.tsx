"use client";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Configurator } from "@/components/catalog/configurator";
import { BriefForm, DraftNote, briefErrors, useBriefDraft, type BriefField } from "@/components/orders/brief-form";
import { Button, buttonClass } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { addToCart } from "@/lib/actions/orders";
import { DatePicker } from "@/components/booking/date-picker";
import type { OfferingConfig } from "@/lib/domain/pricing";

export function ProductPurchase({
  offeringId, vendorId, categoryId, config, leadDays, vatExempt, ordersOpen, loggedIn, briefFields, nextPath, quantityLabel,
}: {
  quantityLabel?: string;
  offeringId: string; vendorId: string; categoryId: string; config: OfferingConfig; leadDays: number; vatExempt: boolean;
  ordersOpen: boolean; loggedIn: boolean; briefFields: BriefField[]; nextPath: string;
}) {
  const t = useTranslations("store");
  const to = useTranslations("orders");
  const [brief, setBrief, draftRestored, clearDraft] = useBriefDraft(`offering:${offeringId}`);
  const [showErrors, setShowErrors] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const booking = !!config.booking?.enabled;
  const [day, setDay] = useState<string | null>(null);
  const errs = briefErrors(briefFields, brief);
  const rfqHref = `/request?offering=${offeringId}&vendor=${vendorId}&category=${categoryId}`;

  if (config.pricing.mode === "quote") {
    return (
      <div className="grid gap-4">
        <p className="text-lg">{t("quoteOnly")}</p>
        <Link href={loggedIn ? rfqHref : `/login?next=${encodeURIComponent(rfqHref)}`} className={buttonClass("primary", "md", "justify-self-start")}>{to("requestQuote")}</Link>
      </div>
    );
  }

  return (
    <Configurator config={config} leadDays={leadDays} vatExempt={vatExempt} quantityLabel={quantityLabel}>
      {(sel, ok) => (
        <div className="grid gap-5">
          {booking && <DatePicker offeringId={offeringId} value={day} onChange={setDay} />}
          {ordersOpen && briefFields.length > 0 && (
            <details className="group rounded-[var(--radius-field)] border border-line bg-paper/60 p-4" open={showErrors && errs.length > 0}>
              <summary className="cursor-pointer font-bold">{to("briefTitle")} {errs.length > 0 && <span className="ms-2 text-sm font-normal text-ink-soft">{to("briefRequired", { count: errs.length })}</span>}</summary>
              <div className="mt-4 grid gap-3">{draftRestored && <DraftNote onClear={clearDraft} />}<BriefForm fields={briefFields} value={brief} onChange={setBrief} errors={showErrors ? errs : []} /></div>
            </details>
          )}
          {msg && <Notice tone={msg.tone}>{msg.text} {msg.tone === "ok" && <Link href="/cart" className="font-semibold underline">{to("goToCart")}</Link>}</Notice>}
          {ordersOpen ? (
            loggedIn ? (
              <Button disabled={!ok || pending || (booking && !day)} onClick={() => {
                if (errs.length) { setShowErrors(true); return; }
                start(async () => {
                  const r = await addToCart({ offeringId, selection: booking && day ? { ...sel, date: day } : sel, brief });
                  if (r?.ok) clearDraft();
                  setMsg(r?.ok ? { tone: "ok", text: to("added") } : { tone: "bad", text: to(`err_${r?.error ?? "generic"}`) });
                });
              }}>{to("addToCart")}</Button>
            ) : (
              <Link href={`/login?next=${encodeURIComponent(nextPath)}`} className={buttonClass("primary")}>{to("loginToOrder")}</Link>
            )
          ) : <p className="text-sm text-ink-soft">{t("orderingSoon")}</p>}
          <Link href={loggedIn ? rfqHref : `/login?next=${encodeURIComponent(rfqHref)}`} className="text-sm font-semibold text-tunnel underline-offset-4 hover:underline">
            {to("customQuote")}
          </Link>
        </div>
      )}
    </Configurator>
  );
}
