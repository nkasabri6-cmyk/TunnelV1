import type { ReactNode } from "react";

const tones = {
  info: "border-tunnel/25 bg-tunnel-tint text-ink",
  ok: "border-ok/30 bg-ok/8 text-ok",
  warn: "border-warn/30 bg-warn/8 text-warn",
  bad: "border-bad/30 bg-bad/8 text-bad",
};

export function Notice({ tone = "info", children, role }: { tone?: keyof typeof tones; children: ReactNode; role?: "status" | "alert" }) {
  return (
    <div role={role ?? (tone === "bad" ? "alert" : "status")} className={`rounded-[var(--radius-field)] border px-4 py-3 text-[0.95rem] ${tones[tone]}`}>
      {children}
    </div>
  );
}

const pill: Record<string, string> = {
  none: "bg-ink/6 text-ink-soft",
  pending: "bg-tunnel-tint text-tunnel",
  needs_info: "bg-warn/12 text-warn",
  approved: "bg-ok/12 text-ok",
  rejected: "bg-bad/10 text-bad",
  suspended: "bg-bad/10 text-bad",
};

export function StatusPill({ status, children }: { status: string; children: ReactNode }) {
  return (
    <span className={`inline-flex h-7 items-center rounded-[var(--radius-chip)] px-3 text-sm font-semibold ${pill[status] ?? pill.none}`}>
      {children}
    </span>
  );
}
