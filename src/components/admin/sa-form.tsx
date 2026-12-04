"use client";
import { useActionState, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { SAState } from "@/lib/actions/super-admin";
import { Button } from "@/components/ui/button";

export function SAForm({ action, children, submit, className = "grid gap-3", variant = "primary", size = "sm", testId }: {
  action: (s: SAState, f: FormData) => Promise<SAState>; children?: React.ReactNode; submit: string; className?: string;
  variant?: "primary" | "quiet" | "ghost" | "danger"; size?: "sm" | "md"; testId?: string;
}) {
  const t = useTranslations("sadmin");
  const [state, run, pending] = useActionState<SAState, FormData>(action, null);
  const [, start] = useTransition();
  return (
    <form className={className} data-testid={testId} onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); start(async () => { run(fd); }); }}>
      {children}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant={variant} size={size} disabled={pending} aria-busy={pending}>{submit}</Button>
        {state && <span role="status" className={`text-sm font-semibold ${state.error ? "text-bad" : "text-ok"}`}>{state.error ? t(`e_${state.error}`) : t(`ok_${state.ok}`)}</span>}
      </div>
    </form>
  );
}
