"use client";
import { useActionState, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { SupportState } from "@/lib/actions/support";
import { Button } from "@/components/ui/button";

/** Form for escalation and rating on a support request. */
export function SupportForm({ action, children, submit, testId, variant = "quiet" }: {
  action: (s: SupportState, f: FormData) => Promise<SupportState>; children: React.ReactNode; submit: string; testId?: string; variant?: "primary" | "quiet";
}) {
  const t = useTranslations("supportPlus");
  const [state, run, pending] = useActionState<SupportState, FormData>(action, null);
  const [, start] = useTransition();
  if (state?.ok) return <p role="status" className="font-semibold text-ok" data-testid={testId ? `${testId}-done` : undefined}>{t(state.ok)}</p>;
  return (
    <form className="grid gap-2" data-testid={testId} onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); start(async () => { run(fd); }); }}>
      {children}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" variant={variant} disabled={pending} aria-busy={pending}>{submit}</Button>
        {state?.error && <span role="status" className="text-sm font-semibold text-bad">{t(`e_${state.error}`)}</span>}
      </div>
    </form>
  );
}
