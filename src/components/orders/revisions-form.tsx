"use client";
import { useActionState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { setOfferingRevisions, type VerState } from "@/lib/actions/versions";
import { Button } from "@/components/ui/button";

export function RevisionsForm({ id, value }: { id: string; value: number | null }) {
  const t = useTranslations("versions");
  const [state, run, pending] = useActionState<VerState, FormData>(setOfferingRevisions, null);
  const [, start] = useTransition();
  return (
    <form className="flex flex-wrap items-end gap-3" data-testid="revisions-form" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); start(async () => { run(fd); }); }}>
      <input type="hidden" name="id" value={id} />
      <label className="grid gap-1 font-semibold">{t("includedLabel")}
        <input name="revisions" type="number" min={0} max={20} defaultValue={value ?? ""} className="h-11 w-28 rounded-[var(--radius-field)] border border-line bg-sheet px-3 font-normal" />
      </label>
      <Button type="submit" size="sm" disabled={pending}>{t("save")}</Button>
      {state && <span role="status" className={`text-sm font-semibold ${state.error ? "text-bad" : "text-ok"}`}>{state.error ? t("error") : t("saved")}</span>}
      <p className="w-full text-sm text-ink-soft">{t("includedHint")}</p>
    </form>
  );
}
