"use client";
import { useActionState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { requestFileFix } from "@/lib/actions/files";

/** The business asks for a fixed print file, with a note the customer sees. */
export function FixRequest({ file }: { file: string }) {
  const t = useTranslations("preflight");
  const [state, run, pending] = useActionState(requestFileFix, null);
  const [, start] = useTransition();
  if (state?.ok) return <p role="status" className="mt-1 text-sm font-semibold text-ok">{t("fixRequested")}</p>;
  return (
    <details className="mt-1 text-sm" data-testid="fix-request">
      <summary className="cursor-pointer font-semibold text-tunnel">{t("askFix")}</summary>
      <form className="mt-2 grid gap-2" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); start(async () => { run(fd); }); }}>
        <input type="hidden" name="file" value={file} />
        <textarea name="note" required minLength={3} maxLength={1000} rows={2} aria-label={t("fixNote")} placeholder={t("fixNote")} className="rounded-[10px] border border-line bg-paper p-2" />
        <div className="flex items-center gap-2">
          <button type="submit" disabled={pending} className="h-9 rounded-full bg-ink px-4 font-semibold text-paper disabled:opacity-60">{t("sendFix")}</button>
          {state?.error && <span role="status" className="font-semibold text-bad">{t(`e_${state.error}`)}</span>}
        </div>
      </form>
    </details>
  );
}
