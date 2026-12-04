"use client";
import { useActionState, useId, useTransition } from "react";
import { useTranslations } from "next-intl";
import { reportContent, type TrustState } from "@/lib/actions/trust";
import { Button } from "@/components/ui/button";

const REASONS = ["spam", "offensive", "fake", "copyright", "scam", "other"] as const;

/** "Report" disclosure: pick a reason, optional note, sent to TUNNEL's moderators. */
export function ReportButton({ kind, target, label }: { kind: "work" | "comment" | "review" | "conversation" | "business" | "offering"; target: string; label?: string }) {
  const t = useTranslations("trust");
  const [state, run, pending] = useActionState<TrustState, FormData>(reportContent, null);
  const [, start] = useTransition();
  const id = useId();
  if (state?.ok) return <p role="status" className="text-sm font-semibold text-ok" data-report-done={target}>{t(state.ok)}</p>;
  return (
    <details className="group max-w-full text-sm open:basis-full [&:not([open])>form]:hidden" data-report={kind}>
      <summary className="inline-flex cursor-pointer list-none items-center rounded-full px-2 py-1 font-semibold text-ink-soft hover:text-ink [&::-webkit-details-marker]:hidden">{label ?? t("report")}</summary>
      <form className="mt-2 grid w-full max-w-sm gap-2 rounded-[14px] bg-sheet p-3 ring-1 ring-line"
        onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); start(async () => { run(fd); }); }}>
        <input type="hidden" name="kind" value={kind} /><input type="hidden" name="target" value={target} />
        <label htmlFor={`${id}-r`} className="font-semibold">{t("why")}</label>
        <select id={`${id}-r`} name="reason" required defaultValue="" className="h-10 rounded-[var(--radius-field)] border border-line bg-paper px-3">
          <option value="" disabled>{t("pick")}</option>
          {REASONS.map((r) => <option key={r} value={r}>{t(`r_${r}`)}</option>)}
        </select>
        <label htmlFor={`${id}-n`} className="font-semibold">{t("note")}</label>
        <textarea id={`${id}-n`} name="note" maxLength={1000} rows={2} className="rounded-[var(--radius-field)] border border-line bg-paper p-2" />
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" size="sm" variant="primary" disabled={pending} aria-busy={pending}>{t("send")}</Button>
          {state?.error && <span role="status" className="font-semibold text-bad">{t(`e_${state.error}`)}</span>}
        </div>
        <p className="text-ink-soft">{t("privacy")}</p>
      </form>
    </details>
  );
}

