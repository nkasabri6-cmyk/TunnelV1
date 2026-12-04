"use client";
import { useActionState, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { SocialState } from "@/lib/actions/social-center";
import { Button } from "@/components/ui/button";

/** Social center action form; shows a review link once when one is returned. */
export function SocialForm({ action, children, submit, className = "grid gap-3", variant = "primary", size = "md", testId }: {
  action: (s: SocialState, f: FormData) => Promise<SocialState>; children?: React.ReactNode; submit: string; className?: string;
  variant?: "primary" | "quiet" | "ghost" | "danger" | "accent"; size?: "sm" | "md" | "lg"; testId?: string;
}) {
  const t = useTranslations("sc");
  const [state, run, pending] = useActionState<SocialState, FormData>(action, null);
  const [, start] = useTransition();
  const link = state?.link ? `${typeof window !== "undefined" ? window.location.origin : ""}${state.link}` : null;
  return (
    <form className={className} data-testid={testId} onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); start(async () => { run(fd); }); }}>
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant={variant} size={size} disabled={pending} aria-busy={pending}>{submit}</Button>
        {state && !link && <span role="status" className={`text-sm font-semibold ${state.error ? "text-bad" : "text-ok"}`}>{state.error ? t(`e_${state.error}`) : t(state.ok!)}</span>}
      </div>
      {link && (
        <div role="status" className="grid gap-2 rounded-[14px] bg-sky/60 p-3" data-testid="review-link">
          <p className="text-sm font-semibold">{t("reviewSent")}</p>
          <code dir="ltr" className="block select-all break-all rounded-lg bg-paper p-2 text-xs" data-link={link}>{link}</code>
          <CopyButton text={link} />
        </div>
      )}
    </form>
  );
}

export function CopyButton({ text, label }: { text: string; label?: string }) {
  const t = useTranslations("sc");
  const [ok, setOk] = useState(false);
  return (
    <button type="button" className="justify-self-start rounded-full px-3 py-1.5 text-sm font-semibold ring-1 ring-line hover:ring-ink"
      onClick={async () => { try { await navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 1500); } catch { /* clipboard blocked */ } }}>
      {ok ? t("copied") : label ?? t("copyText")}
    </button>
  );
}
