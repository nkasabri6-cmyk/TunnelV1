import "server-only";
import { getMyWorkspaces } from "@/lib/session";

/** Workspaces the signed-in person buys through (their personal/customer workspace and any business they can purchase for). */
export async function buyerWorkspaces() {
  const ws = await getMyWorkspaces();
  return ws.filter((w) => w.permissions.includes("*") || w.permissions.includes("orders.purchase"));
}

export const STEPS = ["placed", "accepted", "making", "ready", "delivered"] as const;
const AT: Record<string, number> = { pending_vendor: 0, accepted: 1, in_production: 2, ready: 3, shipped: 3, delivered: 4, completed: 4 };
/** Index of the reached step (-1 for declined/cancelled). */
export const stepOf = (status: string) => AT[status] ?? -1;
