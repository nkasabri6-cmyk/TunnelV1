"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export type PayState = { error?: string; ok?: string } | null;
const uuid = z.uuid();

function errorKey(msg: string) {
  if (msg.includes("not available")) return "unavailable";
  if (msg.includes("nothing to pay") || msg.includes("nothing to pay out")) return "nothing";
  if (msg.includes("in progress") || msg.includes("payments_one_open")) return "inProgress";
  if (msg.includes("reference")) return "reference";
  if (msg.includes("bad amount")) return "amount";
  if (msg.includes("reason")) return "reason";
  if (msg.includes("paid out")) return "paidOut";
  if (msg.includes("forbidden")) return "forbidden";
  if (msg.includes("already open")) return "disputeOpen";
  if (msg.includes("nothing paid")) return "nothing";
  if (msg.includes("closed")) return "disputeClosed";
  if (msg.includes("document number")) return "docNumber";
  return "failed";
}
const refresh = () => revalidatePath("/", "layout");

/** Test provider (demo only — the database refuses it unless 'payments.test' is on). */
export async function payTest(_: PayState, f: FormData): Promise<PayState> {
  if (!(await getUser())) return { error: "forbidden" };
  const order = uuid.safeParse(f.get("order")); const outcome = z.enum(["success", "decline"]).safeParse(f.get("outcome"));
  if (!order.success || !outcome.success) return { error: "failed" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("pay_order_test", { p_order: order.data, p_outcome: outcome.data });
  if (error) return { error: errorKey(error.message) };
  refresh();
  return (data as { status: string }).status === "succeeded" ? { ok: "paid" } : { error: "declined" };
}

export async function reportTransfer(_: PayState, f: FormData): Promise<PayState> {
  if (!(await getUser())) return { error: "forbidden" };
  const order = uuid.safeParse(f.get("order")); const ref = z.string().trim().min(2).max(80).safeParse(f.get("reference"));
  if (!order.success) return { error: "failed" };
  if (!ref.success) return { error: "reference" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("report_bank_transfer", { p_order: order.data, p_reference: ref.data });
  if (error) return { error: errorKey(error.message) };
  refresh();
  return { ok: "transferReported" };
}

export async function confirmTransfer(_: PayState, f: FormData): Promise<PayState> {
  if (!(await getUser())) return { error: "forbidden" };
  const id = uuid.safeParse(f.get("payment"));
  if (!id.success) return { error: "failed" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("confirm_bank_transfer", { p_payment: id.data, p_received: f.get("received") === "true", p_note: null });
  if (error) return { error: errorKey(error.message) };
  refresh();
  return { ok: "confirmed" };
}

export async function refund(_: PayState, f: FormData): Promise<PayState> {
  if (!(await getUser())) return { error: "forbidden" };
  const id = uuid.safeParse(f.get("payment"));
  const amount = z.coerce.number().positive().max(1_000_000).safeParse(f.get("amount"));
  const reason = z.string().trim().min(2).max(300).safeParse(f.get("reason"));
  if (!id.success) return { error: "failed" };
  if (!amount.success) return { error: "amount" };
  if (!reason.success) return { error: "reason" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("refund_payment", { p_payment: id.data, p_amount: Math.round(amount.data * 100), p_reason: reason.data });
  if (error) return { error: errorKey(error.message) };
  refresh();
  return { ok: "refunded" };
}

export async function createPayout(_: PayState, f: FormData): Promise<PayState> {
  const id = uuid.safeParse(f.get("vendor"));
  if (!id.success) return { error: "failed" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_payout", { p_vendor: id.data });
  if (error) return { error: errorKey(error.message) };
  refresh();
  return { ok: "payoutCreated" };
}

export async function markPayout(_: PayState, f: FormData): Promise<PayState> {
  const id = uuid.safeParse(f.get("payout"));
  if (!id.success) return { error: "failed" };
  const paid = f.get("paid") === "true";
  const supabase = await createClient();
  const { error } = await supabase.rpc("mark_payout", { p_payout: id.data, p_paid: paid, p_reference: String(f.get("reference") ?? "") });
  if (error) return { error: errorKey(error.message) };
  refresh();
  return { ok: "confirmed" };
}

const shekels = (v: FormDataEntryValue | null) => { const n = Number(String(v ?? "").replace(",", ".")); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null; };

/** Customer: open a dispute on a paid order (TUNNEL holds no money — the business's payout for it is frozen). */
export async function openDispute(_: PayState, f: FormData): Promise<PayState> {
  if (!(await getUser())) return { error: "forbidden" };
  const order = uuid.safeParse(f.get("order"));
  const reason = z.enum(["not_delivered", "not_as_described", "quality", "double_charge", "other"]).safeParse(f.get("reason"));
  const details = z.string().trim().min(10).max(2000).safeParse(f.get("details"));
  const amount = shekels(f.get("amount"));
  if (!order.success || !reason.success) return { error: "failed" };
  if (!details.success) return { error: "details" };
  if (!amount) return { error: "amount" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("open_dispute", { p_order: order.data, p_reason: reason.data, p_details: details.data, p_amount: amount });
  if (error) return { error: errorKey(error.message) };
  refresh(); return { ok: "disputeOpened" };
}

/** Business: answer a dispute, optionally refunding (the business returns the money itself). */
export async function replyDispute(_: PayState, f: FormData): Promise<PayState> {
  if (!(await getUser())) return { error: "forbidden" };
  const id = uuid.safeParse(f.get("dispute")); const reply = z.string().trim().min(2).max(2000).safeParse(f.get("reply"));
  if (!id.success) return { error: "failed" };
  if (!reply.success) return { error: "reason" };
  const raw = String(f.get("refund") ?? "").trim();
  const amount = raw ? shekels(raw) : null;
  if (raw && !amount) return { error: "amount" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("reply_dispute", { p_dispute: id.data, p_reply: reply.data, p_refund: amount });
  if (error) return { error: errorKey(error.message) };
  refresh(); return { ok: amount ? "disputeRefunded" : "disputeReplied" };
}

/** Customer: withdraw the dispute or ask TUNNEL to decide. */
export async function disputeAction(_: PayState, f: FormData): Promise<PayState> {
  if (!(await getUser())) return { error: "forbidden" };
  const id = uuid.safeParse(f.get("dispute")); const action = z.enum(["withdraw", "escalate"]).safeParse(f.get("action"));
  if (!id.success || !action.success) return { error: "failed" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("dispute_customer_action", { p_dispute: id.data, p_action: action.data });
  if (error) return { error: errorKey(error.message) };
  refresh(); return { ok: action.data === "withdraw" ? "disputeWithdrawn" : "disputeEscalated" };
}

/** TUNNEL finance: decide — refund an amount or reject with a written reason. */
export async function resolveDispute(_: PayState, f: FormData): Promise<PayState> {
  if (!(await getUser())) return { error: "forbidden" };
  const id = uuid.safeParse(f.get("dispute")); const note = z.string().trim().min(5).max(2000).safeParse(f.get("note"));
  if (!id.success) return { error: "failed" };
  if (!note.success) return { error: "reason" };
  const raw = String(f.get("refund") ?? "").trim();
  const amount = raw ? shekels(raw) : 0;
  if (raw && !amount) return { error: "amount" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("resolve_dispute", { p_dispute: id.data, p_refund: amount ?? 0, p_note: note.data });
  if (error) return { error: errorKey(error.message) };
  refresh(); return { ok: amount ? "disputeRefunded" : "disputeRejected" };
}

/** Business: record the credit note its accounting provider issued for a refund (TUNNEL issues no tax documents). */
export async function creditNote(_: PayState, f: FormData): Promise<PayState> {
  if (!(await getUser())) return { error: "forbidden" };
  const id = uuid.safeParse(f.get("refund")); const status = z.enum(["awaiting_provider", "issued", "not_required"]).safeParse(f.get("status"));
  if (!id.success || !status.success) return { error: "failed" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_credit_note", { p_refund: id.data, p_status: status.data, p_ref: String(f.get("ref") ?? "").slice(0, 60) });
  if (error) return { error: errorKey(error.message) };
  refresh(); return { ok: "creditSaved" };
}
