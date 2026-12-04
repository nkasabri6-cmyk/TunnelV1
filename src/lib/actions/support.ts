"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export type SupportState = { error?: string; ok?: string } | null;

/** Escalate a support request to a TUNNEL manager, with a reason. */
export async function escalateTicket(_: SupportState, f: FormData): Promise<SupportState> {
  if (!(await getUser())) return { error: "failed" };
  const p = z.object({ ticket: z.uuid(), reason: z.string().trim().min(3).max(500) }).safeParse({ ticket: f.get("ticket"), reason: f.get("reason") });
  if (!p.success) return { error: "reason" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("escalate_ticket", { p_ticket: p.data.ticket, p_reason: p.data.reason });
  if (error) return { error: error.message.includes("already") ? "already" : "failed" };
  revalidatePath("/", "layout");
  return { ok: "escalated" };
}

/** Rate how the request was handled (once, after it's resolved). */
export async function rateTicket(_: SupportState, f: FormData): Promise<SupportState> {
  if (!(await getUser())) return { error: "failed" };
  const p = z.object({ ticket: z.uuid(), rating: z.coerce.number().int().min(1).max(5), comment: z.string().trim().max(1000).optional() })
    .safeParse({ ticket: f.get("ticket"), rating: f.get("rating"), comment: f.get("comment") || undefined });
  if (!p.success) return { error: "rating" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("rate_ticket", { p_ticket: p.data.ticket, p_rating: p.data.rating, p_comment: p.data.comment ?? null });
  if (error) return { error: error.message.includes("already") ? "alreadyRated" : "failed" };
  revalidatePath("/", "layout");
  return { ok: "rated" };
}
