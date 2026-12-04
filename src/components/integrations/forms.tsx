"use client";
import { useActionState, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { IntState } from "@/lib/actions/integrations";
import { Button } from "@/components/ui/button";

/** Integration action form; shows a newly created key exactly once. */
export function IntForm({ action, children, submit, className = "grid gap-3", variant = "primary", size = "md", testId, endpoint }: {
  action: (s: IntState, f: FormData) => Promise<IntState>; children?: React.ReactNode; submit: string; className?: string;
  variant?: "primary" | "quiet" | "ghost" | "danger"; size?: "sm" | "md" | "lg"; testId?: string; endpoint?: string;
}) {
  const t = useTranslations("integrations");
  const [state, run, pending] = useActionState<IntState, FormData>(action, null);
  const [, start] = useTransition();
  return (
    <form className={className} data-testid={testId} onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); start(async () => { run(fd); }); }}>
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant={variant} size={size} disabled={pending} aria-busy={pending}>{submit}</Button>
        {state?.error && <span role="alert" className="text-sm font-semibold text-bad">{t(`e_${state.error}`)}</span>}
        {state?.ok && !state.secret && <span role="status" className="text-sm font-semibold text-ok">{t("done")}</span>}
      </div>
      {state?.secret && (
        <div role="status" className="grid gap-2 rounded-[14px] bg-sky/60 p-4" data-testid="new-secret">
          <p className="font-semibold">{t("secretOnce")}</p>
          <code dir="ltr" className="block select-all break-all rounded-lg bg-paper p-2 text-sm" data-secret={state.secret}>{state.secret}</code>
          {endpoint && <><p className="text-sm text-ink-soft">{t("endpointUrl")}</p><code dir="ltr" className="block select-all break-all rounded-lg bg-paper p-2 text-xs">{`${endpoint}/${state.secret}`}</code></>}
        </div>
      )}
    </form>
  );
}
