/**
 * Integration Center catalog. "available" = works now in TUNNEL; "platform" = TUNNEL connects it once for everyone
 * (Super Admin); "planned" = needs a partner account or approval that doesn't exist yet. A status is only ever
 * "connected" when a real call has succeeded.
 */
export type IntegrationKey = "claude" | "chatgpt" | "mcp" | "email" | "payments" | "accounting" | "social" | "telephony" | "shipping" | "maps" | "screens";
export type Availability = "available" | "platform" | "planned";
export type Integration = { key: IntegrationKey; group: "ai" | "money" | "comms" | "operations"; availability: Availability; workspace: boolean };

export const INTEGRATIONS: Integration[] = [
  { key: "claude", group: "ai", availability: "available", workspace: true },
  { key: "chatgpt", group: "ai", availability: "available", workspace: true },
  { key: "mcp", group: "ai", availability: "available", workspace: true },
  { key: "screens", group: "operations", availability: "available", workspace: true },
  { key: "email", group: "comms", availability: "platform", workspace: false },
  { key: "payments", group: "money", availability: "platform", workspace: false },
  { key: "maps", group: "operations", availability: "platform", workspace: false },
  { key: "accounting", group: "money", availability: "planned", workspace: true },
  { key: "social", group: "comms", availability: "planned", workspace: true },
  { key: "telephony", group: "comms", availability: "planned", workspace: true },
  { key: "shipping", group: "operations", availability: "planned", workspace: true },
];

export type Status = "connected" | "waiting" | "not_connected" | "failed" | "builtin" | "unavailable";

export const pill: Record<Status, string> = { connected: "bg-ok/12 text-ok", waiting: "bg-accent text-on-accent", not_connected: "bg-ink/6 text-ink-soft", failed: "bg-bad/10 text-bad", builtin: "bg-sky text-cassis", unavailable: "bg-ink/6 text-ink-soft" };
