"use client";
import { useActionState, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { BrandState } from "@/lib/actions/brand-center";
import { Button } from "@/components/ui/button";

/** A form for one brand action; shows the result next to the button. */
export function BrandForm({ action, children, submit, className = "grid gap-3", testId, variant = "primary" }: {
  action: (s: BrandState, f: FormData) => Promise<BrandState>; children: React.ReactNode; submit: string; className?: string; testId?: string; variant?: "primary" | "quiet";
}) {
  const t = useTranslations("brandCenter");
  const [state, run, pending] = useActionState<BrandState, FormData>(action, null);
  const [, start] = useTransition();
  return (
    <form className={className} data-testid={testId} onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); start(async () => { run(fd); }); }}>
      {children}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" variant={variant} disabled={pending} aria-busy={pending}>{submit}</Button>
        {state && <span role="status" className={`text-sm font-semibold ${state.error ? "text-bad" : "text-ok"}`}>{state.error ? t(`e_${state.error}`) : t(state.ok!)}</span>}
      </div>
    </form>
  );
}
