import type { ReactNode } from "react";

/** One empty state for the whole product: the TUNNEL arch with a point of light, a sentence, and the next step. */
export function EmptyState({ title, body, action, testId }: { title: string; body?: string; action?: ReactNode; testId?: string }) {
  return (
    <div className="grid justify-items-center gap-3 rounded-[24px] bg-cream px-6 py-10 text-center" data-testid={testId}>
      <svg viewBox="0 0 120 90" className="h-20 w-auto" aria-hidden>
        <path d="M20 88 V50 A40 40 0 0 1 100 50 V88" fill="none" stroke="var(--color-tunnel)" strokeWidth="10" strokeLinecap="round" />
        <circle cx="60" cy="66" r="7" fill="var(--color-topaze)" />
      </svg>
      <p className="text-lg font-bold">{title}</p>
      {body && <p className="max-w-[42ch] text-ink-soft">{body}</p>}
      {action}
    </div>
  );
}
