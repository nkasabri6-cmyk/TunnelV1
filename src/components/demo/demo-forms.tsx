"use client";
import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { resetDemo, switchAccount, type DemoState } from "@/lib/actions/demo";
import { SubmitButton } from "@/components/ui/submit-button";
import { Notice } from "@/components/ui/notice";

/** "Sign in as …" — one form per account so each button shows its own pending state. */
export function SwitchButton({ account, current, label }: { account: string; current: boolean; label: string }) {
  const t = useTranslations("demo");
  const [state, action] = useActionState<DemoState, FormData>(switchAccount, null);
  if (current) {
    return <span className="inline-flex h-9 shrink-0 items-center rounded-[var(--radius-chip)] bg-ok/10 px-4 text-sm font-semibold text-ok">{t("youAreHere")}</span>;
  }
  return (
    <form action={action} className="shrink-0">
      <input type="hidden" name="account" value={account} />
      <SubmitButton size="sm" variant="quiet" aria-label={label}>{t("enterAs")}</SubmitButton>
      {state?.error && <p role="alert" className="mt-1 max-w-[16ch] text-xs font-semibold text-bad">{t(`err_${state.error}`)}</p>}
    </form>
  );
}

export function ResetForm() {
  const t = useTranslations("demo");
  const [state, action] = useActionState<DemoState, FormData>(resetDemo, null);
  const [sure, setSure] = useState(false);
  return (
    <form action={action} className="mt-5 grid gap-4">
      <label className="flex items-start gap-3 text-[0.95rem]">
        <input type="checkbox" name="confirm" value="reset" checked={sure} onChange={(e) => setSure(e.target.checked)}
          className="mt-1 size-5 shrink-0 accent-[var(--color-bad)]" />
        {t("resetConfirm")}
      </label>
      <div><SubmitButton variant="danger" disabled={!sure} className="border border-bad/40">{t("resetCta")}</SubmitButton></div>
      {state?.error && <Notice tone="bad">{t(`err_${state.error}`)}</Notice>}
    </form>
  );
}
