"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export type MsState = { error?: string; ok?: string } | null;
const refresh = () => revalidatePath("/[locale]/app/[org]/projects/[id]", "page");
const err = (m: string) => m.includes("forbidden") ? "forbidden" : m.includes("locked") ? "locked" : m.includes("already") ? "already" : m.includes("no amount") ? "noAmount" : m.includes("billed milestone") ? "billed" : "failed";

export async function saveMilestone(_: MsState, f: FormData): Promise<MsState> {
  if (!(await getUser())) return { error: "failed" };
  const p = z.object({ project: z.uuid(), id: z.uuid().optional(), title: z.string().trim().min(2).max(120),
    due: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), amount: z.coerce.number().min(0).max(1000000) })
    .safeParse({ project: f.get("project"), id: f.get("id") || undefined, title: f.get("title"), due: f.get("due") || undefined, amount: f.get("amount") || 0 });
  if (!p.success) return { error: "validation" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_milestone", { p_project: p.data.project, p_id: p.data.id ?? null, p_title: p.data.title, p_due: p.data.due ?? null, p_amount: Math.round(p.data.amount * 100) });
  if (error) return { error: err(error.message) };
  refresh(); return { ok: p.data.id ? "saved" : "added" };
}

export async function milestoneAction(_: MsState, f: FormData): Promise<MsState> {
  if (!(await getUser())) return { error: "failed" };
  const p = z.object({ id: z.uuid(), action: z.enum(["done", "undo", "bill", "delete"]) }).safeParse({ id: f.get("id"), action: f.get("action") });
  if (!p.success) return { error: "failed" };
  const supabase = await createClient();
  const { error } = p.data.action === "bill" ? await supabase.rpc("bill_milestone", { p_id: p.data.id })
    : p.data.action === "delete" ? await supabase.rpc("delete_milestone", { p_id: p.data.id })
    : await supabase.rpc("set_milestone_done", { p_id: p.data.id, p_done: p.data.action === "done" });
  if (error) return { error: err(error.message) };
  refresh(); return { ok: p.data.action };
}
