"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getProfile, isStaff } from "@/lib/session";
import { dbErrorKey } from "@/lib/domain/validation";

export type AdminState = { error?: string; ok?: boolean } | null;

async function staff(roles?: ("admin" | "support" | "finance")[]) {
  const p = await getProfile();
  if (!isStaff(p, roles)) throw new Error("forbidden"); // RLS / RPC checks again server-side
  return createClient();
}

export async function reviewVendor(_: AdminState, form: FormData): Promise<AdminState> {
  const parsed = z.object({
    app_id: z.uuid(), decision: z.enum(["approved", "needs_info", "rejected", "suspended"]), note: z.string().trim().max(1000),
  }).safeParse({ app_id: form.get("app_id"), decision: form.get("decision"), note: form.get("note") ?? "" });
  if (!parsed.success) return { error: "validation" };
  if (["needs_info", "rejected"].includes(parsed.data.decision) && !parsed.data.note) return { error: "noteRequired" };
  const supabase = await staff(["admin", "support"]);
  const { error } = await supabase.rpc("review_vendor_application", {
    p_app: parsed.data.app_id, p_decision: parsed.data.decision, p_note: parsed.data.note || null,
  });
  if (error) return { error: dbErrorKey(error.message) };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function addCommissionRule(_: AdminState, form: FormData): Promise<AdminState> {
  const parsed = z.object({
    scope: z.enum(["global", "category", "vendor"]),
    rate: z.coerce.number().min(0).max(50),
    category_id: z.union([z.uuid(), z.literal("")]),
    vendor_slug: z.string().trim().toLowerCase().max(48),
    starts_at: z.string().min(1),
    ends_at: z.string(),
    note: z.string().trim().max(200),
  }).safeParse(Object.fromEntries(["scope", "rate", "category_id", "vendor_slug", "starts_at", "ends_at", "note"].map((k) => [k, form.get(k) ?? ""])));
  if (!parsed.success) return { error: "validation" };
  const d = parsed.data;
  const supabase = await staff(["admin", "finance"]);
  let orgId: string | null = null;
  if (d.scope === "vendor") {
    const { data } = await supabase.from("organizations").select("id").eq("slug", d.vendor_slug).maybeSingle();
    if (!data) return { error: "validation" };
    orgId = data.id;
  }
  if (d.scope === "category" && !d.category_id) return { error: "validation" };
  const user = await getProfile();
  const { error } = await supabase.from("commission_rules").insert({
    scope: d.scope,
    rate_bps: Math.round(d.rate * 100),
    category_id: d.scope === "global" ? null : d.category_id || null,
    org_id: orgId,
    starts_at: new Date(d.starts_at).toISOString(),
    ends_at: d.ends_at ? new Date(d.ends_at).toISOString() : null,
    note: d.note || null,
    created_by: user!.id,
  });
  if (error) return { error: dbErrorKey(error.message) };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function toggleFlag(form: FormData) {
  const key = z.string().regex(/^[a-z0-9_.]{2,60}$/).parse(form.get("key"));
  const enabled = form.get("enabled") === "true";
  const supabase = await staff();
  const user = await getProfile();
  await supabase.from("feature_flags").update({ enabled: !enabled, updated_by: user!.id, updated_at: new Date().toISOString() }).eq("key", key);
  revalidatePath("/", "layout");
}

export async function addEarlyAccess(form: FormData) {
  const email = z.email().parse(String(form.get("email") ?? "").trim().toLowerCase());
  const supabase = await staff(["admin"]);
  const user = await getProfile();
  await supabase.from("early_access").upsert({ email, note: String(form.get("note") ?? "").slice(0, 200) || null, added_by: user!.id });
  revalidatePath("/", "layout");
}

export async function removeEarlyAccess(form: FormData) {
  const supabase = await staff(["admin"]);
  await supabase.from("early_access").delete().eq("email", z.email().parse(form.get("email")));
  revalidatePath("/", "layout");
}
