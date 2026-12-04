"use client";
import { useActionState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { moveOrderStage, type StageState } from "@/lib/actions/order-stages";
import { Button } from "@/components/ui/button";

/** Vendor control: pick the next stage (and an optional note the customer sees on the timeline). */
export function StageForm({ order, options }: { order: string; options: { key: string; label: string }[] }) {
  const t = useTranslations("stages");
  const [state, run, pending] = useActionState<StageState, FormData>(moveOrderStage, null);
  const [, start] = useTransition();
  return (
    <form className="mt-4 grid gap-2" data-testid="stage-form" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); start(async () => { run(fd); }); }}>
      <input type="hidden" name="order" value={order} />
      <label className="grid gap-1 text-sm font-semibold">{t("moveTo")}
        <select name="stage" className="h-10 w-full min-w-0 rounded-[var(--radius-field)] border border-line bg-sheet px-2 font-normal" defaultValue={options[0]?.key}>
          {options.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-sm font-semibold">{t("noteForCustomer")}
        <input name="note" maxLength={500} className="h-10 w-full min-w-0 rounded-[var(--radius-field)] border border-line bg-sheet px-3 font-normal" />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={pending} aria-busy={pending}>{t("update")}</Button>
        {state && <span role="status" className={`text-sm font-semibold ${state.error ? "text-bad" : "text-ok"}`}>{state.error ? t(`e_${state.error}`) : t("moved")}</span>}
      </div>
    </form>
  );
}
