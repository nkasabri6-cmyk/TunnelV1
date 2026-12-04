"use client";
import { useActionState, useRef, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { FinState } from "@/lib/actions/finance-center";
import { Button } from "@/components/ui/button";

/** Small action form for the finance center: shows the outcome next to the button. */
export function FinForm({ action, children, submit, className = "grid gap-3", variant = "primary", size = "md", testId, reset }: {
  action: (s: FinState, f: FormData) => Promise<FinState>; children?: React.ReactNode; submit: string; className?: string;
  variant?: "primary" | "quiet" | "ghost" | "danger"; size?: "sm" | "md"; testId?: string; reset?: boolean;
}) {
  const t = useTranslations("fin");
  const ref = useRef<HTMLFormElement>(null);
  const [state, run, pending] = useActionState<FinState, FormData>(async (s, f) => {
    const r = await action(s, f);
    if (reset && r?.ok) ref.current?.reset();
    return r;
  }, null);
  const [, start] = useTransition();
  return (
    <form ref={ref} className={className} data-testid={testId} onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); start(async () => { run(fd); }); }}>
      {children}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant={variant} size={size} disabled={pending} aria-busy={pending}>{submit}</Button>
        {state && <span role="status" className={`text-sm font-semibold ${state.error ? "text-bad" : "text-ok"}`}>
          {state.error ? t(`e_${state.error}`) : t(`ok_${state.ok}`, { n: state.n ?? 0 })}</span>}
      </div>
    </form>
  );
}
