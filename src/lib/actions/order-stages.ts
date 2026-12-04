"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export type StageState = { error?: string; ok?: string } | null;

/** Move a marketplace order to a stage of its field (the status follows). */
export async function moveOrderStage(_: StageState, f: FormData): Promise<StageState> {
  const p = z.object({ order: z.uuid(), stage: z.string().regex(/^[a-z_]{2,30}$/), note: z.string().max(500) })
    .safeParse({ order: f.get("order"), stage: f.get("stage"), note: String(f.get("note") ?? "").trim() });
  if (!p.success) return { error: "validation" };
  if (!(await getUser())) return { error: "forbidden" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_order_stage", { p_order: p.data.order, p_stage: p.data.stage, p_note: p.data.note || null });
  if (error) {
    const m = error.message;
    return { error: m.includes("proof not approved") ? "proofNotApproved" : m.includes("cannot go back") ? "back" : m.includes("shipping") ? "shipping" : m.includes("forbidden") ? "forbidden" : m.includes("not in progress") ? "notInProgress" : "failed" };
  }
  revalidatePath("/", "layout");
  return { ok: "moved" };
}
