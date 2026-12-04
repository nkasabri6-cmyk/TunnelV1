"use client";
import { useActionState, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { MsState } from "@/lib/actions/milestones";
import { Button } from "@/components/ui/button";

export function MsForm({ action, children, submit, className = "grid gap-3", variant = "quiet", testId }: {
  action: (s: MsState, f: FormData) => Promise<MsState>; children: React.ReactNode; submit: string; className?: string; variant?: "primary" | "quiet" | "ghost"; testId?: string;
}) {
  const t = useTranslations("milestones");
  const [state, run, pending] = useActionState<MsState, FormData>(action, null);
  const [, start] = useTransition();
  return (
    <form className={className} data-testid={testId} onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); start(async () => { run(fd); }); }}>
      {children}
      <Button type="submit" size="sm" variant={variant} disabled={pending} aria-busy={pending}>{submit}</Button>
      {state?.error && <span role="status" className="text-sm font-semibold text-bad">{t(`e_${state.error}`)}</span>}
    </form>
  );
}
