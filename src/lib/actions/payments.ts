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
