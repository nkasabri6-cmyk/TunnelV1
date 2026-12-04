"use client";
import { useActionState, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { TrustState } from "@/lib/actions/trust";
import { Button } from "@/components/ui/button";

/** Small action form for trust actions (block, moderation decisions). */
export function TrustForm({ action, children, submit, variant = "quiet", className = "flex flex-wrap items-center gap-2", testId }: {
  action: (s: TrustState, f: FormData) => Promise<TrustState>; children?: React.ReactNode; submit: string; variant?: "primary" | "quiet" | "ghost"; className?: string; testId?: string;
}) {
  const t = useTranslations("trust");
  const [state, run, pending] = useActionState<TrustState, FormData>(action, null);
  const [, start] = useTransition();
  return (
    <form className={className} data-testid={testId} onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); start(async () => { run(fd); }); }}>
      {children}
      <Button type="submit" size="sm" variant={variant} disabled={pending} aria-busy={pending}>{submit}</Button>
      {state && <span role="status" className={`text-sm font-semibold ${state.error ? "text-bad" : "text-ok"}`}>{state.error ? t(`e_${state.error}`) : t(state.ok!)}</span>}
    </form>
  );
}
