"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export type InvState = { ok?: string; error?: string } | null;
const count = z.union([z.literal(""), z.coerce.number().int().min(0).max(10_000_000)]);

/** 7.12: stock for the whole product; empty = not tracked. */
export async function setStock(_: InvState, f: FormData): Promise<InvState> {
  const p = z.object({ id: z.uuid(), stock: count }).safeParse({ id: f.get("id"), stock: String(f.get("stock") ?? "") });
  if (!p.success || !(await getUser())) return { error: "invalid" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_offering_stock", { p_offering: p.data.id, p_stock: p.data.stock === "" ? null : p.data.stock });
  if (error) return { error: error.message.includes("forbidden") ? "forbidden" : "failed" };
  revalidatePath("/", "layout"); return { ok: "saved" };
}

/** 7.9: a variant is a combination of option values with its own SKU and stock. */
export async function saveVariant(_: InvState, f: FormData): Promise<InvState> {
  const options: Record<string, string> = {};
  for (const [k, v] of f.entries()) if (k.startsWith("opt:") && String(v)) options[k.slice(4)] = String(v);
  const p = z.object({ offering: z.uuid(), sku: z.string().trim().max(60), stock: count })
    .safeParse({ offering: f.get("offering"), sku: String(f.get("sku") ?? ""), stock: String(f.get("stock") ?? "") });
  if (!p.success || !Object.keys(options).length || !(await getUser())) return { error: "variant" };
  const supabase = await createClient();
  const { error } = await supabase.from("offering_variants").upsert({ offering_id: p.data.offering, options, sku: p.data.sku || null,
    stock: p.data.stock === "" ? null : p.data.stock }, { onConflict: "offering_id,options" });
  if (error) return { error: error.code === "23505" ? "skuTaken" : "failed" };
  revalidatePath("/", "layout"); return { ok: "saved" };
}

export async function deleteVariant(f: FormData) {
  const id = z.uuid().safeParse(f.get("id"));
  if (!id.success || !(await getUser())) return;
  const supabase = await createClient();
  await supabase.from("offering_variants").delete().eq("id", id.data);
  revalidatePath("/", "layout");
}
