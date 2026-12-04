"use server";
import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { createClient } from "@/lib/supabase/server";
import { getUser } from "@/lib/session";

export type BizState = { error?: string; ok?: string } | null;

const uuid = z.uuid();
const optUuid = z.union([z.uuid(), z.literal("")]).transform((v) => v || null);
const optDate = z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.literal("")]).transform((v) => v || null);
const shekelToAgorot = z.union([z.literal(""), z.coerce.number().min(0).max(100000000)]).transform((v) => (v === "" ? null : Math.round(v * 100)));
const text = (max: number) => z.string().trim().max(max).transform((v) => v || null);
const fd = (form: FormData, keys: string[]) => Object.fromEntries(keys.map((k) => [k, form.get(k) ?? ""]));

async function db() {
  const user = await getUser();
  if (!user) throw new Error("auth required");
  return { supabase: await createClient(), user };
}
const fail = (message?: string): BizState => ({
  error: /another workspace|not a member/.test(message ?? "") ? "crossWorkspace" : /row-level security|forbidden/.test(message ?? "") ? "forbidden"
    : /invalid document line/.test(message ?? "") ? "badLine" : /below payments/.test(message ?? "") ? "belowPayments" : "generic",
});
const done = (ok = "saved"): BizState => { revalidatePath("/", "layout"); return { ok }; };

// ------------------------------- contacts -------------------------------
const contactSchema = z.object({
  org_id: uuid, kind: z.enum(["client", "lead", "supplier", "subcontractor"]), name: z.string().trim().min(1).max(160),
  company: text(160), email: z.union([z.email(), z.literal("")]).transform((v) => v || null), phone: text(30), tax_id: text(20),
  address: text(300), notes: text(8000), source: z.enum(["direct", "marketplace", "referral", "social", "website", "other"]),
  lead_stage: z.union([z.enum(["new", "contacted", "proposal", "won", "lost"]), z.literal("")]).transform((v) => v || null),
  tags: z.string().transform((v) => v.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 10)),
});
const CONTACT_KEYS = ["org_id", "kind", "name", "company", "email", "phone", "tax_id", "address", "notes", "source", "lead_stage", "tags"];

export async function saveContact(_: BizState, form: FormData): Promise<BizState> {
  const p = contactSchema.safeParse(fd(form, CONTACT_KEYS));
  if (!p.success) return { error: "validation" };
  const { supabase, user } = await db();
  const id = form.get("id");
  const row = { ...p.data, lead_stage: p.data.kind === "lead" ? p.data.lead_stage ?? "new" : null };
  const { data, error } = id
    ? await supabase.from("contacts").update(row).eq("id", uuid.parse(id)).select("id").single()
    : await supabase.from("contacts").insert({ ...row, created_by: user.id, owner_id: user.id }).select("id").single();
  if (error || !data) return fail(error?.message);
  if (!id) redirect({ href: `/app/${form.get("org_slug")}/clients/${data.id}`, locale: (await getLocale()) as Locale });
  return done();
}

export async function archiveContact(form: FormData) {
  const { supabase } = await db();
  await supabase.from("contacts").update({ archived: form.get("archived") === "true" }).eq("id", uuid.parse(form.get("id")));
  revalidatePath("/", "layout");
}

// ------------------------------- projects -------------------------------
const projectSchema = z.object({
  org_id: uuid, title: z.string().trim().min(2).max(160), description: text(8000), client_id: optUuid,
  status: z.enum(["planning", "active", "on_hold", "done", "cancelled"]), start_date: optDate, due_date: optDate,
  budget: shekelToAgorot, manager_id: optUuid,
});
const PROJECT_KEYS = ["org_id", "title", "description", "client_id", "status", "start_date", "due_date", "budget", "manager_id"];

export async function saveProject(_: BizState, form: FormData): Promise<BizState> {
  const p = projectSchema.safeParse(fd(form, PROJECT_KEYS));
  if (!p.success) return { error: "validation" };
  const { supabase, user } = await db();
  const id = form.get("id");
  const { data, error } = id
    ? await supabase.from("projects").update(p.data).eq("id", uuid.parse(id)).select("id").single()
    : await supabase.from("projects").insert({ ...p.data, created_by: user.id }).select("id").single();
  if (error || !data) return fail(error?.message);
  if (!id) redirect({ href: `/app/${form.get("org_slug")}/projects/${data.id}`, locale: (await getLocale()) as Locale });
  return done();
}

export async function setProjectMember(form: FormData) {
  const { supabase } = await db();
  const project_id = uuid.parse(form.get("project_id")); const user_id = uuid.parse(form.get("user_id"));
  if (form.get("op") === "remove") await supabase.from("project_members").delete().eq("project_id", project_id).eq("user_id", user_id);
  else await supabase.from("project_members").insert({ project_id, user_id });
  revalidatePath("/", "layout");
}

// --------------------------------- tasks ---------------------------------
const taskSchema = z.object({
  org_id: uuid, project_id: optUuid, title: z.string().trim().min(1).max(200), description: text(8000),
  priority: z.enum(["low", "normal", "high", "urgent"]), assignee_id: optUuid, due_date: optDate,
});

export async function saveTask(_: BizState, form: FormData): Promise<BizState> {
  const p = taskSchema.safeParse(fd(form, ["org_id", "project_id", "title", "description", "priority", "assignee_id", "due_date"]));
  if (!p.success) return { error: "validation" };
  const { supabase, user } = await db();
  const id = form.get("id");
  const { error } = id
    ? await supabase.from("tasks").update(p.data).eq("id", uuid.parse(id))
    : await supabase.from("tasks").insert({ ...p.data, created_by: user.id });
  if (error) return fail(error.message);
  return done(id ? "saved" : "created");
}

export async function moveTask(form: FormData) {
  const { supabase } = await db();
  await supabase.rpc("set_task_status", { p_task: uuid.parse(form.get("id")), p_status: z.enum(["todo", "in_progress", "review", "done"]).parse(form.get("status")) });
  revalidatePath("/", "layout");
}

export async function deleteTask(form: FormData) {
  const { supabase } = await db();
  await supabase.from("tasks").delete().eq("id", uuid.parse(form.get("id")));
  revalidatePath("/", "layout");
}

export async function logTime(_: BizState, form: FormData): Promise<BizState> {
  const p = z.object({ org_id: uuid, project_id: optUuid, task_id: optUuid, hours: z.coerce.number().min(0.05).max(24), work_date: optDate, note: text(500) })
    .safeParse(fd(form, ["org_id", "project_id", "task_id", "hours", "work_date", "note"]));
  if (!p.success) return { error: "validation" };
  const { supabase, user } = await db();
  const { hours, work_date, ...rest } = p.data;
  const { error } = await supabase.from("time_entries").insert({ ...rest, user_id: user.id, minutes: Math.round(hours * 60), ...(work_date ? { work_date } : {}) });
  if (error) return fail(error.message);
  return done("logged");
}

// ------------------------------- documents -------------------------------
const line = z.object({ description: z.string().trim().min(1).max(300), qty: z.number().positive().max(1000000), unit_price: z.number().min(0).max(100000000) });
export async function saveDocument(input: {
  id?: string; org_id: string; org_slug: string; kind: "quote" | "work_order" | "invoice_record"; client_id: string | null; project_id: string | null;
  status: string; issue_date: string; valid_until: string | null; due_date?: string; items: { description: string; qty: number; unit_price: number }[];
  discount: number; vat_exempt: boolean; notes: string; external_ref: string;
}): Promise<BizState> {
  const p = z.object({
    id: z.uuid().optional(), org_id: uuid, org_slug: z.string(), kind: z.enum(["quote", "work_order", "invoice_record"]),
    client_id: z.uuid().nullable(), project_id: z.uuid().nullable(), status: z.enum(["draft", "sent", "accepted", "rejected", "paid", "cancelled"]),
    issue_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), valid_until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(), due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    items: z.array(line).min(1).max(100), discount: z.number().int().min(0), vat_exempt: z.boolean(), notes: z.string().max(4000), external_ref: z.string().max(80),
  }).safeParse(input);
  if (!p.success) return { error: "validation" };
  const { supabase, user } = await db();
  const { id, org_slug, ...row } = p.data;
  const payload = { ...row, notes: row.notes || null, external_ref: row.external_ref || null,
    items: row.items.map((i) => ({ ...i, unit_price: Math.round(i.unit_price * 100) })) };
  const { data, error } = id
    ? await supabase.from("biz_documents").update(payload).eq("id", id).select("id").single()
    : await supabase.from("biz_documents").insert({ ...payload, created_by: user.id }).select("id").single();
  if (error || !data) return fail(error?.message);
  if (!id) redirect({ href: `/app/${org_slug}/documents/${data.id}`, locale: (await getLocale()) as Locale });
  return done();
}

// -------------------------------- finance --------------------------------
const CATEGORIES = ["sales", "services", "printing", "materials", "suppliers", "subcontractors", "salaries", "rent", "software", "advertising",
  "equipment", "transport", "platform_fees", "taxes", "general"] as const;
export async function addEntry(_: BizState, form: FormData): Promise<BizState> {
  const p = z.object({
    org_id: uuid, kind: z.enum(["income", "expense"]), amount: z.coerce.number().positive().max(100000000), vat_included: z.boolean(),
    entry_date: optDate, category: z.enum(CATEGORIES), description: text(500), contact_id: optUuid, project_id: optUuid,
  }).safeParse({ ...fd(form, ["org_id", "kind", "amount", "entry_date", "category", "description", "contact_id", "project_id"]), vat_included: form.get("vat_included") === "on" });
  if (!p.success) return { error: "validation" };
  const { supabase, user } = await db();
  const gross = Math.round(p.data.amount * 100);
  const net = p.data.vat_included ? Math.round(gross / 1.18) : gross;
  const { vat_included, amount, entry_date, ...rest } = p.data;
  void amount;
  const { error } = await supabase.from("finance_entries").insert({ ...rest, amount: net, vat: vat_included ? gross - net : 0, created_by: user.id,
    ...(entry_date ? { entry_date } : {}), ...(form.get("is_media") === "on" ? { is_media: true } : {}) });
  if (error) return fail(error.message);
  return done("added");
}

export async function deleteEntry(form: FormData) {
  const { supabase } = await db();
  await supabase.from("finance_entries").delete().eq("id", uuid.parse(form.get("id")));
  revalidatePath("/", "layout");
}
