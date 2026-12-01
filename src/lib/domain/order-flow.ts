/** UI mirror of transition_order(): which buttons to show. The database enforces the same table. */
export type OrderStatus = "pending_vendor" | "accepted" | "in_production" | "ready" | "shipped" | "delivered" | "completed" | "declined" | "cancelled";

const VENDOR: Record<string, OrderStatus[]> = {
  pending_vendor: ["accepted", "declined"], accepted: ["in_production", "cancelled"], in_production: ["ready"],
  ready: ["shipped", "delivered"], shipped: ["delivered"],
};
const BUYER: Record<string, OrderStatus[]> = { pending_vendor: ["cancelled"], delivered: ["completed"], shipped: ["completed"] };

export const nextStatuses = (status: OrderStatus, side: "vendor" | "buyer") => (side === "vendor" ? VENDOR : BUYER)[status] ?? [];
export const needsNote = (to: OrderStatus) => to === "declined" || to === "cancelled";
export const STATUS_TONE: Record<OrderStatus, string> = {
  pending_vendor: "pending", accepted: "pending", in_production: "pending", ready: "pending", shipped: "pending",
  delivered: "approved", completed: "approved", declined: "rejected", cancelled: "rejected",
};
