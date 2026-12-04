"use client";
import { useActionState, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { CampaignState } from "@/lib/actions/campaigns";
import { Button } from "@/components/ui/button";

/** Campaign form: keeps typed values after an error, reports the result. */
export function CampaignForm({ action, children, submit, className = "grid gap-3", variant = "primary", size = "md", testId }: {
  action: (s: CampaignState, f: FormData) => Promise<CampaignState>; children?: React.ReactNode; submit: string; className?: string;
  variant?: "primary" | "quiet" | "ghost" | "danger" | "accent"; size?: "sm" | "md" | "lg"; testId?: string;
}) {
  const t = useTranslations("campaigns");
  const [state, run, pending] = useActionState<CampaignState, FormData>(action, null);
  const [, start] = useTransition();
  return (
    <form className={className} data-testid={testId} onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); start(async () => { run(fd); }); }}>
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant={variant} size={size} disabled={pending} aria-busy={pending}>{submit}</Button>
        {state && <span role="status" className={`text-sm font-semibold ${state.error ? "text-bad" : "text-ok"}`}>{state.error ? t(`e_${state.error}`) : t(state.ok!)}</span>}
      </div>
    </form>
  );
}
