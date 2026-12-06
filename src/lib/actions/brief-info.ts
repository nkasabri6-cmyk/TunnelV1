"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export type InfoState = { ok?: true; error?: string; missing?: string[] } | null;

/** The business asks the customer to complete details missing from the brief (9.9). */
export async function requestOrderInfo(_: InfoState, f: FormData): Promise<InfoState> {
  const p = z.object({ order: z.uuid(), note: z.string().trim().min(3).max(1000) }).safeParse({ order: f.get("order"), note: f.get("note") });
  if (!p.success || !(await getUser())) return { error: "note" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("request_order_info", { p_order: p.data.order, p_note: p.data.note });
  if (error) return { error: error.message.includes("closed") ? "closed" : error.message.includes("forbidden") ? "forbidden" : "failed" };
  revalidatePath("/", "layout"); return { ok: true };
}

/** The customer completes or corrects the brief of an order line while the order is still being prepared. */
export async function updateOrderBrief(itemId: string, brief: Record<string, unknown>): Promise<InfoState> {
  if (!z.uuid().safeParse(itemId).success || !(await getUser())) return { error: "failed" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_order_brief", { p_item: itemId, p_brief: brief });
  if (error) {
    if (error.message.includes("brief incomplete")) return { error: "incomplete", missing: error.message.split(":").pop()!.trim().split(",") };
    return { error: error.message.includes("closed") ? "closed" : error.message.includes("forbidden") ? "forbidden" : "failed" };
  }
  revalidatePath("/", "layout"); return { ok: true };
}
