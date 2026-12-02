"use client";
import { useActionState, useRef, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { SiteState } from "@/lib/actions/outdoor";
import { Notice } from "@/components/ui/notice";
import { Button } from "@/components/ui/button";

/** A form for one server action: shows the error or success message and clears itself after success. */
export function ActionForm({ action, children, submit, ok, className = "grid gap-3", testId }: {
  action: (s: SiteState, f: FormData) => Promise<SiteState>; children: React.ReactNode; submit: string; ok: string; className?: string; testId?: string;
}) {
  const t = useTranslations("outdoorBiz");
  const te = useTranslations("errors");
  const [state, run, pending] = useActionState<SiteState, FormData>(action, null);
  const [, start] = useTransition();
  const ref = useRef<HTMLFormElement>(null);
  const field = state?.result?.field as string | undefined;
  // submit without React's automatic form reset: what was typed stays after an error; the form clears only after success
  const onSend = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    start(async () => { run(fd); });
  };
  return (
    <form ref={ref} onSubmit={onSend} className={className} key={state?.ok ? JSON.stringify(state) : "f"} data-testid={testId}>
      {state?.error && <Notice tone="bad">{state.error === "validation" && field ? t("fieldError", { field: t.has(`f_${field}`) ? t(`f_${field}`) : field }) : t.has(state.error) ? t(state.error) : te(state.error)}</Notice>}
      {state?.ok && <Notice tone="ok">{ok}</Notice>}
      {children}
      <Button type="submit" variant="quiet" disabled={pending} aria-busy={pending} className="justify-self-start">{submit}</Button>
    </form>
  );
}
