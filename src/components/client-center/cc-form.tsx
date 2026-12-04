"use client";
import { useActionState, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { CCState } from "@/lib/actions/client-center";
import { Button } from "@/components/ui/button";

/** Action form for the client center. When an action returns a private link, it is shown once with a copy button. */
export function CCForm({ action, children, submit, className = "grid gap-3", variant = "primary", size = "md", testId, reset }: {
  action: (s: CCState, f: FormData) => Promise<CCState>; children?: React.ReactNode; submit: string; className?: string;
  variant?: "primary" | "quiet" | "ghost" | "danger"; size?: "sm" | "md"; testId?: string; reset?: boolean;
}) {
  const t = useTranslations("cc");
  const ref = useRef<HTMLFormElement>(null);
  const [copied, setCopied] = useState(false);
  const [state, run, pending] = useActionState<CCState, FormData>(async (s, f) => {
    const r = await action(s, f);
    if (reset && r?.ok) ref.current?.reset();
    setCopied(false);
    return r;
  }, null);
  const [, start] = useTransition();
  const link = state?.path && typeof window !== "undefined" ? `${window.location.origin}${state.path}` : null;
  return (
    <form ref={ref} className={className} data-testid={testId} onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); start(async () => { run(fd); }); }}>
      {children}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant={variant} size={size} disabled={pending} aria-busy={pending}>{submit}</Button>
        {state && <span role="status" className={`text-sm font-semibold ${state.error ? "text-bad" : "text-ok"}`}>{state.error ? t(`e_${state.error}`) : t(`ok_${state.ok}`)}</span>}
      </div>
      {link && (
        <div className="grid gap-2 rounded-[14px] bg-sky/50 p-3 text-sm" data-testid="private-link">
          <p className="font-semibold">{t("linkOnce")}</p>
          <div className="flex min-w-0 items-center gap-2">
            <input readOnly value={link} dir="ltr" className="h-9 min-w-0 flex-1 rounded-[10px] border border-line bg-paper px-2 text-xs" onFocus={(e) => e.currentTarget.select()} aria-label={t("privateLink")} />
            <button type="button" className="h-9 shrink-0 rounded-full bg-tunnel px-3 font-semibold text-paper" onClick={() => { navigator.clipboard?.writeText(link).then(() => setCopied(true), () => {}); }}>
              {copied ? t("copied") : t("copy")}
            </button>
          </div>
        </div>
      )}
    </form>
  );
}
