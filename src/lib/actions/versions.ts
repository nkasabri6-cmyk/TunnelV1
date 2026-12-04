"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export type VerState = { error?: string; ok?: string } | null;

/** How many revision rounds a product includes (empty = not stated). */
export async function setOfferingRevisions(_: VerState, f: FormData): Promise<VerState> {
  const raw = String(f.get("revisions") ?? "").trim();
  const p = z.object({ id: z.uuid(), n: z.union([z.literal(""), z.coerce.number().int().min(0).max(20)]) }).safeParse({ id: f.get("id"), n: raw });
  if (!p.success) return { error: "validation" };
  if (!(await getUser())) return { error: "forbidden" };
  const supabase = await createClient();
  const { error, count } = await supabase.from("offerings").update({ revisions: raw === "" ? null : Number(p.data.n) }, { count: "exact" }).eq("id", p.data.id);
  if (error || !count) return { error: "forbidden" };
  revalidatePath("/", "layout");
  return { ok: "saved" };
}
