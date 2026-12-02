"use client";
import { useActionState, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { resetDemo, switchAccount, type DemoState } from "@/lib/actions/demo";
import { SubmitButton } from "@/components/ui/submit-button";
import { Notice } from "@/components/ui/notice";
import { IconCheck } from "@/components/ui/icons";

/** "Sign in as …" — one form per account so each button shows its own pending state. */
export function SwitchButton({ account, current, label, next, text, variant = "quiet" }: {
  account: string; current: boolean; label: string; next?: string; text?: string; variant?: "quiet" | "primary";
}) {
  const t = useTranslations("demo");
  const [state, action] = useActionState<DemoState, FormData>(switchAccount, null);
  if (current && !next) {
    return <span className="inline-flex h-9 shrink-0 items-center rounded-[var(--radius-chip)] bg-ok/10 px-4 text-sm font-semibold text-ok">{t("youAreHere")}</span>;
  }
  return (
    <form action={action} className="shrink-0">
      <input type="hidden" name="account" value={account} />
      {next && <input type="hidden" name="next" value={next} />}
      <SubmitButton size="sm" variant={variant} aria-label={label}>{text ?? t("enterAs")}</SubmitButton>
      {state?.error && <p role="alert" className="mt-1 max-w-[16ch] text-xs font-semibold text-bad">{t(`err_${state.error}`)}</p>}
    </form>
  );
}

/** System card entry: pick a role (when there are several) and go straight in. */
export function SystemEnter({ roles, landing, systemName }: { roles: { account: string; label: string }[]; landing?: string; systemName: string }) {
  const t = useTranslations("demo");
  const [state, action] = useActionState<DemoState, FormData>(switchAccount, null);
  return (
    <form action={action} className="grid gap-2">
      {landing && <input type="hidden" name="next" value={landing} />}
      {roles.length > 1 ? (
        <label className="grid gap-1 text-sm font-semibold">{t("enterAsRole")}
          <select name="account" className="h-11 rounded-[12px] border border-line bg-paper px-3 text-base font-medium">
            {roles.map((r) => <option key={r.account} value={r.account}>{r.label}</option>)}
          </select>
        </label>
      ) : <input type="hidden" name="account" value={roles[0].account} />}
      <SubmitButton aria-label={`${t("enter")}: ${systemName}`} className="w-full">{t("enter")}</SubmitButton>
      {state?.error && <p role="alert" className="text-sm font-semibold text-bad">{t(`err_${state.error}`)}</p>}
    </form>
  );
}

/** Scenario steps with ticks remembered in this browser. */
export function StepTick({ scenario, index }: { scenario: string; index: number }) {
  const t = useTranslations("demo");
  const key = `tunnel-demo:${scenario}`;
  const [done, setDone] = useState(false);
  useEffect(() => {
    try { setDone((JSON.parse(localStorage.getItem(key) ?? "[]") as number[]).includes(index)); } catch { /* storage unavailable */ }
  }, [key, index]);
  const toggle = () => {
    setDone((d) => {
      try {
        const set = new Set(JSON.parse(localStorage.getItem(key) ?? "[]") as number[]);
        if (d) set.delete(index); else set.add(index);
        localStorage.setItem(key, JSON.stringify([...set]));
      } catch { /* ignore */ }
      return !d;
    });
  };
  return (
    <button type="button" onClick={toggle} aria-pressed={done} aria-label={t("done")}
      className={`grid size-10 shrink-0 place-items-center rounded-full font-bold transition-colors ${done ? "bg-ok text-paper" : "bg-paper text-ink ring-2 ring-line hover:ring-tunnel"}`}>
      {done ? <IconCheck className="size-5" /> : index + 1}
    </button>
  );
}

export function ResetTicks({ scenario }: { scenario: string }) {
  const t = useTranslations("demo");
  return (
    <button type="button" className="text-sm font-semibold text-tunnel underline"
      onClick={() => { try { localStorage.removeItem(`tunnel-demo:${scenario}`); } catch { /* ignore */ } location.reload(); }}>{t("restart")}</button>
  );
}

export function ResetForm() {
  const t = useTranslations("demo");
  const [state, action] = useActionState<DemoState, FormData>(resetDemo, null);
  const [sure, setSure] = useState(false);
  return (
    <form action={action} className="mt-5 grid gap-4">
      <label className="flex items-start gap-3 text-[0.95rem]">
        <input type="checkbox" name="confirm" value="reset" checked={sure} onChange={(e) => setSure(e.target.checked)}
          className="mt-1 size-5 shrink-0 accent-[var(--color-bad)]" />
        {t("resetConfirm")}
      </label>
      <div><SubmitButton variant="danger" disabled={!sure} className="border border-bad/40">{t("resetCta")}</SubmitButton></div>
      {state?.error && <Notice tone="bad">{t(`err_${state.error}`)}</Notice>}
    </form>
  );
}
