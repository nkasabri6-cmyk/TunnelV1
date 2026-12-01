"use client";
import { useTranslations } from "next-intl";
import { Configurator } from "@/components/catalog/configurator";
import type { OfferingConfig } from "@/lib/domain/pricing";

/** Configurator + next step. Ordering is wired in once the order engine ships; until then we say so plainly. */
export function ProductPurchase({ config, leadDays, vatExempt, checkoutOpen }: { config: OfferingConfig; leadDays: number; vatExempt: boolean; checkoutOpen: boolean }) {
  const t = useTranslations("store");
  return (
    <Configurator config={config} leadDays={leadDays} vatExempt={vatExempt}>
      {() => (!checkoutOpen ? <p className="text-sm text-ink-soft">{t("orderingSoon")}</p> : null)}
    </Configurator>
  );
}
