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

/** Save what a monthly package includes and its terms. */
export async function setPackageTerms(_: VerState, f: FormData): Promise<VerState> {
  const labels = f.getAll("item_label").map((x) => String(x).trim()), qtys = f.getAll("item_qty").map((x) => Number(x));
  const items = labels.map((label, i) => ({ label: label.slice(0, 80), qty: qtys[i] })).filter((x) => x.label && x.qty > 0);
  const p = z.object({ id: z.uuid(), min: z.coerce.number().int().min(1).max(24), notice: z.coerce.number().int().min(0).max(90), extras: z.string().max(500),
    ad: z.enum(["none", "required", "optional"]), adNote: z.string().max(300) })
    .safeParse({ id: f.get("id"), min: f.get("min_months") || 1, notice: f.get("notice_days") || 0, extras: String(f.get("extras") ?? "").trim(), ad: f.get("ad_budget"),
      adNote: String(f.get("ad_budget_note") ?? "").trim() });
  if (!p.success || items.length === 0) return { error: "validation" };
  if (!(await getUser())) return { error: "forbidden" };
  const supabase = await createClient();
  const terms = { items, min_months: p.data.min, notice_days: p.data.notice, extras: p.data.extras || undefined, ad_budget: p.data.ad, ad_budget_note: p.data.adNote || undefined };
  const { error, count } = await supabase.from("offerings").update({ package_terms: terms }, { count: "exact" }).eq("id", p.data.id);
  if (error || !count) return { error: "forbidden" };
  revalidatePath("/", "layout");
  return { ok: "saved" };
}
