"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export type PromoState = { error?: string; ok?: string } | null;
const uuid = z.string().uuid();

const schema = z.object({
  org_id: uuid, title: z.string().trim().min(2).max(80), kind: z.enum(["percent", "amount"]),
  value: z.coerce.number().positive().max(1000000), offering_ids: z.array(uuid).max(200),
  code: z.union([z.literal(""), z.string().trim().regex(/^[A-Za-z0-9_-]{3,24}$/)]),
  min_subtotal: z.coerce.number().min(0).max(1000000), starts_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  ends_at: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]), max_uses: z.union([z.literal(""), z.coerce.number().int().positive().max(100000)]),
});

/** Create a deal (automatic) or a coupon (with a code) for the business's products or whole store. */
export async function savePromotion(_: PromoState, form: FormData): Promise<PromoState> {
  const p = schema.safeParse({
    org_id: form.get("org_id"), title: form.get("title"), kind: form.get("kind"), value: form.get("value"), offering_ids: form.getAll("offering_ids"),
    code: form.get("code") ?? "", min_subtotal: form.get("min_subtotal") || 0, starts_at: form.get("starts_at"), ends_at: form.get("ends_at") ?? "",
    max_uses: form.get("max_uses") ?? "",
  });
  if (!p.success) return { error: "validation" };
  const d = p.data;
  if (d.kind === "percent" && (d.value < 1 || d.value > 90 || !Number.isInteger(d.value))) return { error: "percent" };
  if (d.ends_at && d.ends_at <= d.starts_at) return { error: "dates" };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "forbidden" };
  const { error } = await supabase.from("promotions").insert({
    org_id: d.org_id, title: d.title, kind: d.kind, value: d.kind === "percent" ? d.value : Math.round(d.value * 100),
    offering_ids: d.offering_ids.length ? d.offering_ids : null, code: d.code || null, min_subtotal: Math.round(d.min_subtotal * 100),
    starts_at: new Date(`${d.starts_at}T00:00:00`).toISOString(), ends_at: d.ends_at ? new Date(`${d.ends_at}T23:59:59`).toISOString() : null,
    max_uses: d.max_uses === "" ? null : d.max_uses, created_by: user.id,
  });
  if (error) return { error: /duplicate|unique/.test(error.message) ? "codeTaken" : /another business/.test(error.message) ? "validation" : "forbidden" };
  revalidatePath("/", "layout");
  return { ok: "created" };
}

export async function togglePromotion(form: FormData) {
  const id = uuid.parse(form.get("id"));
  const supabase = await createClient();
  await supabase.from("promotions").update({ active: form.get("active") === "1" }).eq("id", id);
  revalidatePath("/", "layout");
}

/** Shopper: use a coupon code with one business at the next checkout (or clear it). */
export async function applyCoupon(_: PromoState, form: FormData): Promise<PromoState> {
  const vendor = uuid.safeParse(form.get("vendor"));
  const code = String(form.get("code") ?? "").trim();
  if (!vendor.success || code.length > 24) return { error: "invalid" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("apply_coupon", { p_vendor: vendor.data, p_code: code || null });
  if (error) return { error: "invalid" };
  revalidatePath("/", "layout");
  return { ok: code ? "applied" : "cleared" };
}
