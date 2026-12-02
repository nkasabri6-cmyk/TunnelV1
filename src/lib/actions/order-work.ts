"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export type WorkState = { error?: string; ok?: string } | null;
const uuid = z.string().uuid();
const optUuid = z.union([z.literal("").transform(() => null), uuid]).nullable();
const optDate = z.union([z.literal("").transform(() => null), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]).nullable();

/** Open work on a marketplace order: project + linked client + steps (RPC start_order_work). */
export async function startOrderWork(_: WorkState, form: FormData): Promise<WorkState> {
  const order = uuid.safeParse(form.get("order"));
  const steps = String(form.get("steps") ?? "").split("\n").map((s) => s.trim()).filter(Boolean);
  if (!order.success || steps.length === 0 || steps.length > 30 || steps.some((s) => s.length > 200)) return { error: "validation" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("start_order_work", { p_order: order.data, p_steps: steps });
  if (error) return { error: /accept/.test(error.message) ? "notAccepted" : /forbidden/.test(error.message) ? "forbidden" : "generic" };
  revalidatePath("/", "layout");
  return { ok: "started" };
}

/** Assign a step to a team member (and optionally a due date). Managers only (RLS + member check in the task trigger). */
export async function assignStep(_: WorkState, form: FormData): Promise<WorkState> {
  const p = z.object({ id: uuid, assignee_id: optUuid, due_date: optDate }).safeParse({
    id: form.get("id"), assignee_id: form.get("assignee_id") ?? "", due_date: form.get("due_date") ?? "" });
  if (!p.success) return { error: "validation" };
  const supabase = await createClient();
  const { data, error } = await supabase.from("tasks").update({ assignee_id: p.data.assignee_id, due_date: p.data.due_date }).eq("id", p.data.id).select("id");
  if (error || !data?.length) return { error: "forbidden" };
  revalidatePath("/", "layout");
  return { ok: "saved" };
}

/** Add one more step to an order's project. */
export async function addStep(_: WorkState, form: FormData): Promise<WorkState> {
  const p = z.object({ org: uuid, project: uuid, title: z.string().trim().min(1).max(200) }).safeParse({
    org: form.get("org"), project: form.get("project"), title: form.get("title") });
  if (!p.success) return { error: "validation" };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "forbidden" };
  const { data: last } = await supabase.from("tasks").select("sort").eq("project_id", p.data.project).order("sort", { ascending: false }).limit(1).maybeSingle();
  const { error } = await supabase.from("tasks").insert({ org_id: p.data.org, project_id: p.data.project, title: p.data.title, sort: (last?.sort ?? 0) + 1, created_by: user.id });
  if (error) return { error: "forbidden" };
  revalidatePath("/", "layout");
  return { ok: "added" };
}
