"use client";
import { useActionState, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { PayState } from "@/lib/actions/payments";
import { Button } from "@/components/ui/button";

/** A payment action form: keeps typed values on error, reports the result in the payment strings. */
export function PayForm({ action, children, submit, variant = "quiet", className = "grid gap-2", size = "md", testId }: {
  action: (s: PayState, f: FormData) => Promise<PayState>; children?: React.ReactNode; submit: string;
  variant?: "primary" | "quiet" | "danger" | "ghost"; className?: string; size?: "sm" | "md" | "lg"; testId?: string;
}) {
  const t = useTranslations("pay");
  const [state, run, pending] = useActionState<PayState, FormData>(action, null);
  const [, start] = useTransition();
  return (
    <form className={className} data-testid={testId} onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); start(async () => { run(fd); }); }}>
      {children}
      <Button type="submit" variant={variant} size={size} disabled={pending} aria-busy={pending}>{submit}</Button>
      {state && (
        <p role="status" className={`text-sm font-semibold ${state.error ? "text-bad" : "text-ok"}`}>
          {state.error ? (t.has(`e_${state.error}`) ? t(`e_${state.error}`) : t.has(state.error) ? t(state.error) : state.error) : t(state.ok!)}
        </p>
      )}
    </form>
  );
}
