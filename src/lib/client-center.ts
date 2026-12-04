/** Shared helpers for the client center (M43). */
export const CONTRACT_TONE: Record<string, string> = { draft: "bg-ink/5", sent: "bg-sky text-tunnel", signed: "bg-ok/10 text-ok", declined: "bg-bad/10 text-bad", expired: "bg-ink/5", cancelled: "bg-ink/5 text-ink-soft" };
export type PlanItem = { key: string; label: string; qty: number };
export type UsageRow = { item_key: string; label: string; included: number; done: number; approved: number; pending: number; remaining: number; overage: number };
/** System timeline entries are stored as "event:detail". */
export const splitEvent = (body: string) => { const i = body.indexOf(":"); return i < 0 ? { event: body, detail: "" } : { event: body.slice(0, i), detail: body.slice(i + 1) }; };
