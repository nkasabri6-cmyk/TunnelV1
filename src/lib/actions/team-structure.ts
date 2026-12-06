"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export type TsState = { ok?: string; error?: string } | null;
const uuid = z.uuid();
const done = (ok = "saved"): TsState => { revalidatePath("/", "layout"); return { ok }; };

/** Y4.1 — departments */
export async function addDepartment(_: TsState, f: FormData): Promise<TsState> {
  const p = z.object({ org: uuid, name: z.string().trim().min(1).max(60) }).safeParse({ org: f.get("org"), name: f.get("name") });
  if (!p.success || !(await getUser())) return { error: "name" };
  const supabase = await createClient();
  const { error } = await supabase.from("org_departments").insert({ org_id: p.data.org, name: p.data.name });
  if (error) return { error: error.code === "23505" ? "taken" : "forbidden" };
  return done();
}
export async function deleteDepartment(f: FormData) {
  const id = uuid.safeParse(f.get("id")); if (!id.success || !(await getUser())) return;
  const supabase = await createClient(); await supabase.from("org_departments").delete().eq("id", id.data); revalidatePath("/", "layout");
}
export async function setMemberDepartment(f: FormData) {
  const p = z.object({ org: uuid, user: uuid, dep: z.union([z.literal(""), uuid]) }).safeParse({ org: f.get("org"), user: f.get("user"), dep: f.get("dep") ?? "" });
  if (!p.success || !(await getUser())) return;
  const supabase = await createClient();
  await supabase.rpc("set_member_department", { p_org: p.data.org, p_user: p.data.user, p_department: p.data.dep || null });
  revalidatePath("/", "layout");
}

/** Y4.2 — task templates: one step per line, "title | days | after step number". */
export async function saveTaskTemplate(_: TsState, f: FormData): Promise<TsState> {
  const p = z.object({ org: uuid, name: z.string().trim().min(1).max(80), lines: z.string().max(8000) }).safeParse({ org: f.get("org"), name: f.get("name"), lines: f.get("lines") });
  if (!p.success || !(await getUser())) return { error: "invalid" };
  const steps: { title: string; offset_days: number; after?: number }[] = [];
  for (const raw of p.data.lines.split("\n").map((l) => l.trim()).filter(Boolean)) {
    const [title, days, after] = raw.split("|").map((x) => x.trim());
    const d = Number(days ?? 0); const a = after ? Number(after) - 1 : undefined;
    if (!title || !Number.isInteger(d) || d < 0 || d > 365 || (a !== undefined && (!Number.isInteger(a) || a < 0 || a >= steps.length))) return { error: "line", ok: undefined };
    steps.push({ title: title.slice(0, 140), offset_days: d, ...(a !== undefined ? { after: a } : {}) });
  }
  if (!steps.length || steps.length > 40) return { error: "line" };
  const supabase = await createClient();
  const { error } = await supabase.from("task_templates").insert({ org_id: p.data.org, name: p.data.name, steps });
  if (error) return { error: "forbidden" };
  return done();
}
export async function deleteTaskTemplate(f: FormData) {
  const id = uuid.safeParse(f.get("id")); if (!id.success || !(await getUser())) return;
  const supabase = await createClient(); await supabase.from("task_templates").delete().eq("id", id.data); revalidatePath("/", "layout");
}
export async function applyTaskTemplate(_: TsState, f: FormData): Promise<TsState> {
  const p = z.object({ tpl: uuid, project: uuid, start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).safeParse({ tpl: f.get("tpl"), project: f.get("project"), start: f.get("start") });
  if (!p.success || !(await getUser())) return { error: "invalid" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("apply_task_template", { p_template: p.data.tpl, p_project: p.data.project, p_start: p.data.start });
  if (error) return { error: error.message.includes("forbidden") ? "forbidden" : "failed" };
  revalidatePath("/", "layout"); return { ok: String(data) };
}

/** 12.20 — attendance */
export async function clockIn(f: FormData) {
  const org = uuid.safeParse(f.get("org")); if (!org.success || !(await getUser())) return;
  const supabase = await createClient(); await supabase.rpc("clock_in", { p_org: org.data, p_note: null }); revalidatePath("/", "layout");
}
export async function clockOut(f: FormData) {
  const org = uuid.safeParse(f.get("org")); if (!org.success || !(await getUser())) return;
  const supabase = await createClient(); await supabase.rpc("clock_out", { p_org: org.data }); revalidatePath("/", "layout");
}
