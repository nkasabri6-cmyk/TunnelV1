"use client";
import { useActionState, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { OpsState } from "@/lib/actions/ops";
import { Button } from "@/components/ui/button";

/** A small form for the approvals / automations / rights screens: shows the result in words next to the button. */
export function OpsForm({ action, children, submit, variant = "primary", testid, className = "grid gap-3" }: {
  action: (s: OpsState, f: FormData) => Promise<OpsState>; children: React.ReactNode; submit: React.ReactNode; variant?: "primary" | "quiet"; testid?: string; className?: string;
}) {
  const t = useTranslations("opsSuite");
  const [state, run, pending] = useActionState<OpsState, FormData>(action, null);
  const [, start] = useTransition();
  return (
    <form className={className} data-testid={testid} onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); const form = e.currentTarget; start(async () => { run(fd); }); if (form.dataset.reset === "1") form.reset(); }}>
      {children}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" variant={variant} disabled={pending} aria-busy={pending}>{submit}</Button>
        {state && <span role="status" className={`text-sm font-semibold ${state.error ? "text-bad" : "text-ok"}`}>{state.error ? t(`e_${state.error}`) : t(`ok_${state.ok}`)}</span>}
      </div>
    </form>
  );
}
