"use client";
import { useActionState, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { SiteState } from "@/lib/actions/site-content";
import { Button } from "@/components/ui/button";

export function SiteForm({ action, children, submit, className = "grid gap-4", variant = "primary", testId }: {
  action: (s: SiteState, f: FormData) => Promise<SiteState>; children: React.ReactNode; submit: string; className?: string; variant?: "primary" | "quiet" | "ghost"; testId?: string;
}) {
  const t = useTranslations("siteContent");
  const [state, run, pending] = useActionState<SiteState, FormData>(action, null);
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
