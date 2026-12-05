"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export type OpsState = { error?: string; ok?: string } | null;
const refresh = () => revalidatePath("/[locale]/app/[org]", "layout");
const err = (m: string) => m.includes("forbidden") || m.includes("row-level") ? "forbidden" : m.includes("reason required") ? "reason"
  : m.includes("own request") ? "own" : m.includes("already") ? "already" : m.includes("too many") ? "tooMany" : "failed";

const money = z.preprocess((v) => (v === "" || v == null ? undefined : v), z.coerce.number().min(0).max(10000000).optional());

export async function requestApproval(_: OpsState, f: FormData): Promise<OpsState> {
  if (!(await getUser())) return { error: "failed" };
  const p = z.object({ org: z.uuid(), kind: z.enum(["expense", "discount", "quote", "purchase", "document", "time_off", "other"]),
    title: z.string().trim().min(2).max(140), details: z.string().trim().max(2000).optional(), amount: money })
    .safeParse({ org: f.get("org"), kind: f.get("kind"), title: f.get("title"), details: f.get("details") || undefined, amount: f.get("amount") });
  if (!p.success) return { error: "validation" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("request_approval", { p_org: p.data.org, p_kind: p.data.kind, p_title: p.data.title, p_details: p.data.details ?? null,
    p_amount: p.data.amount === undefined ? null : Math.round(p.data.amount * 100), p_project: null });
  if (error) return { error: err(error.message) };
  refresh(); return { ok: "sent" };
}

export async function decideApproval(_: OpsState, f: FormData): Promise<OpsState> {
  if (!(await getUser())) return { error: "failed" };
  const p = z.object({ id: z.uuid(), decision: z.enum(["approved", "rejected", "cancel"]), note: z.string().trim().max(1000).optional() })
    .safeParse({ id: f.get("id"), decision: f.get("decision"), note: f.get("note") || undefined });
  if (!p.success) return { error: "validation" };
  const supabase = await createClient();
  const { error } = p.data.decision === "cancel" ? await supabase.rpc("cancel_approval", { p_id: p.data.id })
    : await supabase.rpc("decide_approval", { p_id: p.data.id, p_decision: p.data.decision, p_note: p.data.note ?? null });
  if (error) return { error: err(error.message) };
  refresh(); return { ok: p.data.decision };
}

export async function saveAutomation(_: OpsState, f: FormData): Promise<OpsState> {
  if (!(await getUser())) return { error: "failed" };
  const p = z.object({ org: z.uuid(), recipe: z.enum(["task_due", "invoice_overdue", "deal_idle", "new_order_task", "rights_expiring", "approval_waiting"]),
    enabled: z.boolean(), days: z.coerce.number().int().min(1).max(90) })
    .safeParse({ org: f.get("org"), recipe: f.get("recipe"), enabled: f.get("enabled") === "on", days: f.get("days") || 3 });
  if (!p.success) return { error: "validation" };
  const supabase = await createClient();
  const { error } = await supabase.from("org_automations").upsert({ org_id: p.data.org, recipe: p.data.recipe, enabled: p.data.enabled, days: p.data.days, updated_at: new Date().toISOString() });
  if (error) return { error: err(error.message) };
  refresh(); return { ok: "saved" };
}

const rightSchema = z.object({
  org: z.uuid(), id: z.uuid().optional(), title: z.string().trim().min(2).max(140),
  media_kind: z.enum(["image", "video", "music", "font", "text", "design", "other"]), source: z.enum(["own", "client", "stock", "licensed", "creator", "ai"]),
  licensor: z.string().trim().max(140).optional(), license: z.string().trim().max(300).optional(), usage_scope: z.string().trim().max(500).optional(),
  territories: z.string().trim().max(140).optional(), starts_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), expires_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  reference_url: z.url().regex(/^https?:\/\//).optional(), notes: z.string().trim().max(1000).optional(),
});
export async function saveRight(_: OpsState, f: FormData): Promise<OpsState> {
  if (!(await getUser())) return { error: "failed" };
  const raw = Object.fromEntries(["org", "id", "title", "media_kind", "source", "licensor", "license", "usage_scope", "territories", "starts_on", "expires_on", "reference_url", "notes"]
    .map((k) => [k, (f.get(k) as string | null) || undefined]));
  const p = rightSchema.safeParse(raw);
  if (!p.success) return { error: "validation" };
  if (p.data.starts_on && p.data.expires_on && p.data.expires_on < p.data.starts_on) return { error: "dates" };
  const { org, id, ...row } = p.data;
  const supabase = await createClient();
  const clean = Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v ?? null]));
  const { error } = id ? await supabase.from("media_rights").update(clean).eq("id", id) : await supabase.from("media_rights").insert({ org_id: org, ...clean });
  if (error) return { error: err(error.message) };
  refresh(); return { ok: id ? "saved" : "added" };
}

export async function deleteRight(_: OpsState, f: FormData): Promise<OpsState> {
  const id = z.uuid().safeParse(f.get("id"));
  if (!id.success || !(await getUser())) return { error: "failed" };
  const supabase = await createClient();
  const { error, count } = await supabase.from("media_rights").delete({ count: "exact" }).eq("id", id.data);
  if (error || !count) return { error: "forbidden" };
  refresh(); return { ok: "deleted" };
}

export async function saveBudgetLine(_: OpsState, f: FormData): Promise<OpsState> {
  if (!(await getUser())) return { error: "failed" };
  const p = z.object({ org: z.uuid(), project: z.uuid(), category: z.enum(["crew", "equipment", "location", "set", "media", "printing", "suppliers", "subcontractors", "travel", "talent", "software", "other"]),
    label: z.string().trim().min(2).max(120), planned: z.coerce.number().min(0).max(10000000) })
    .safeParse({ org: f.get("org"), project: f.get("project"), category: f.get("category"), label: f.get("label"), planned: f.get("planned") });
  if (!p.success) return { error: "validation" };
  const supabase = await createClient();
  const { error } = await supabase.from("project_budget_lines").insert({ org_id: p.data.org, project_id: p.data.project, category: p.data.category, label: p.data.label, planned: Math.round(p.data.planned * 100) });
  if (error) return { error: err(error.message) };
  refresh(); return { ok: "added" };
}

export async function deleteBudgetLine(_: OpsState, f: FormData): Promise<OpsState> {
  const id = z.uuid().safeParse(f.get("id"));
  if (!id.success || !(await getUser())) return { error: "failed" };
  const supabase = await createClient();
  const { error, count } = await supabase.from("project_budget_lines").delete({ count: "exact" }).eq("id", id.data);
  if (error || !count) return { error: "forbidden" };
  refresh(); return { ok: "deleted" };
}
