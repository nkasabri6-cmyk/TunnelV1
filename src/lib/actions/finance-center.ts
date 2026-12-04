"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

/** Finance center actions (M42). Nothing here charges anyone: payments are recorded, reminders go to the email outbox. */
export type FinState = { error?: string; ok?: string; n?: number } | null;
const uuid = z.uuid();
const METHODS = ["bank_transfer", "credit_card", "bit", "cash", "check", "other"] as const;
const CATEGORIES = ["sales", "services", "printing", "materials", "suppliers", "subcontractors", "salaries", "rent", "software", "advertising",
  "equipment", "transport", "platform_fees", "taxes", "general"] as const;
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** "1,234.50" ₪ → agorot */
const money = z.string().transform((s) => Number(s.replace(/[,\s₪]/g, ""))).pipe(z.number().positive().max(100000000)).transform((n) => Math.round(n * 100));
const opt = (v: FormDataEntryValue | null) => (uuid.safeParse(v).success ? String(v) : null);
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const done = (ok: string, n?: number): FinState => { revalidatePath("/", "layout"); return { ok, n }; };
const err = (m: string): FinState => {
  const map: [string, string][] = [["exceeds balance", "overpay"], ["future", "future"], ["not open", "notOpen"], ["no email", "noEmail"],
    ["already reminded", "already"], ["nothing due", "nothingDue"], ["below payments", "belowPayments"], ["row-level", "forbidden"], ["forbidden", "forbidden"],
    ["another workspace", "forbidden"], ["duplicate key", "duplicate"], ["check constraint", "validation"]];
  return { error: map.find(([k]) => m.includes(k))?.[1] ?? "failed" };
};
async function db() {
  if (!(await getUser())) return null;
  return createClient();
}

export async function recordPayment(_: FinState, f: FormData): Promise<FinState> {
  const p = z.object({ org: uuid, doc: uuid, amount: money, paid_on: date, method: z.enum(METHODS), reference: z.string().max(80) })
    .safeParse({ org: f.get("org"), doc: f.get("doc"), amount: str(f, "amount"), paid_on: str(f, "paid_on"), method: f.get("method"), reference: str(f, "reference") });
  if (!p.success) return { error: "validation" };
  const s = await db(); if (!s) return { error: "forbidden" };
  const { error } = await s.from("doc_payments").insert({ org_id: p.data.org, document_id: p.data.doc, amount: p.data.amount, paid_on: p.data.paid_on,
    method: p.data.method, reference: p.data.reference || null });
  return error ? err(error.message) : done("paymentSaved");
}

export async function deletePayment(_: FinState, f: FormData): Promise<FinState> {
  const id = uuid.safeParse(f.get("id")); if (!id.success) return { error: "validation" };
  const s = await db(); if (!s) return { error: "forbidden" };
  const { error, count } = await s.from("doc_payments").delete({ count: "exact" }).eq("id", id.data);
  if (error) return err(error.message);
  return count ? done("deleted") : { error: "forbidden" };
}

export async function remindPayment(_: FinState, f: FormData): Promise<FinState> {
  const p = z.object({ doc: uuid, channel: z.enum(["email", "phone", "whatsapp", "other"]), note: z.string().max(300) })
    .safeParse({ doc: f.get("doc"), channel: f.get("channel"), note: str(f, "note") });
  if (!p.success) return { error: "validation" };
  const s = await db(); if (!s) return { error: "forbidden" };
  const { error } = await s.rpc("send_payment_reminder", { p_doc: p.data.doc, p_channel: p.data.channel, p_note: p.data.note || null });
  return error ? err(error.message) : done(p.data.channel === "email" ? "reminderQueued" : "reminderLogged");
}

export async function saveBill(_: FinState, f: FormData): Promise<FinState> {
  const p = z.object({ org: uuid, description: z.string().min(2).max(200), reference: z.string().max(80), amount: money, issue_date: date, due_date: date,
    category: z.enum(CATEGORIES) })
    .safeParse({ org: f.get("org"), description: str(f, "description"), reference: str(f, "reference"), amount: str(f, "amount"),
      issue_date: str(f, "issue_date"), due_date: str(f, "due_date"), category: f.get("category") });
  if (!p.success) return { error: "validation" };
  if (p.data.due_date < p.data.issue_date) return { error: "dueBeforeIssue" };
  const vatIncluded = f.get("vat_included") === "on", noVat = f.get("no_vat") === "on";
  const net = noVat ? p.data.amount : vatIncluded ? Math.round(p.data.amount / 1.18) : p.data.amount;
  const vat = noVat ? 0 : vatIncluded ? p.data.amount - net : Math.round(net * 0.18);
  const s = await db(); if (!s) return { error: "forbidden" };
  const { error } = await s.from("bills").insert({ org_id: p.data.org, supplier_id: opt(f.get("supplier")), project_id: opt(f.get("project")),
    description: p.data.description, reference: p.data.reference || null, amount: net, vat, issue_date: p.data.issue_date, due_date: p.data.due_date,
    category: p.data.category, is_media: f.get("is_media") === "on" });
  return error ? err(error.message) : done("billSaved");
}

export async function setBillStatus(_: FinState, f: FormData): Promise<FinState> {
  const p = z.object({ id: uuid, status: z.enum(["open", "paid", "cancelled"]), method: z.enum(METHODS).optional(), paid_on: date.optional() })
    .safeParse({ id: f.get("id"), status: f.get("status"), method: f.get("method") || undefined, paid_on: f.get("paid_on") || undefined });
  if (!p.success) return { error: "validation" };
  const s = await db(); if (!s) return { error: "forbidden" };
  const row = p.data.status === "paid" ? { status: "paid", method: p.data.method ?? "bank_transfer", paid_on: p.data.paid_on ?? null } : { status: p.data.status };
  const { error, count } = await s.from("bills").update(row, { count: "exact" }).eq("id", p.data.id);
  if (error) return err(error.message);
  return count ? done(p.data.status === "paid" ? "billPaid" : "saved") : { error: "forbidden" };
}

export async function saveRecurring(_: FinState, f: FormData): Promise<FinState> {
  const p = z.object({ org: uuid, kind: z.enum(["income", "expense"]), title: z.string().min(2).max(120), amount: money, category: z.enum(CATEGORIES),
    every: z.enum(["month", "quarter", "year"]), next_date: date, end_date: z.union([date, z.literal("")]) })
    .safeParse({ org: f.get("org"), kind: f.get("kind"), title: str(f, "title"), amount: str(f, "amount"), category: f.get("category"), every: f.get("every"),
      next_date: str(f, "next_date"), end_date: str(f, "end_date") });
  if (!p.success) return { error: "validation" };
  const contact = opt(f.get("contact"));
  const issue = f.get("issue_document") === "on";
  if (issue && (p.data.kind !== "income" || !contact)) return { error: "needClient" };
  if (p.data.end_date && p.data.end_date < p.data.next_date) return { error: "validation" };
  const s = await db(); if (!s) return { error: "forbidden" };
  const { error } = await s.from("recurring_items").insert({ org_id: p.data.org, kind: p.data.kind, title: p.data.title, amount: p.data.amount,
    vat_rate: f.get("no_vat") === "on" ? 0 : 0.18, category: p.data.category, contact_id: contact, project_id: opt(f.get("project")), every: p.data.every,
    next_date: p.data.next_date, end_date: p.data.end_date || null, is_subscription: f.get("is_subscription") === "on", is_media: f.get("is_media") === "on",
    issue_document: issue });
  return error ? err(error.message) : done("recurringSaved");
}

export async function toggleRecurring(_: FinState, f: FormData): Promise<FinState> {
  const id = uuid.safeParse(f.get("id")); if (!id.success) return { error: "validation" };
  const s = await db(); if (!s) return { error: "forbidden" };
  const { error, count } = await s.from("recurring_items").update({ active: f.get("active") === "true" }, { count: "exact" }).eq("id", id.data);
  if (error) return err(error.message);
  return count ? done("saved") : { error: "forbidden" };
}

export async function postRecurring(_: FinState, f: FormData): Promise<FinState> {
  const org = uuid.safeParse(f.get("org")); if (!org.success) return { error: "validation" };
  const s = await db(); if (!s) return { error: "forbidden" };
  const { data, error } = await s.rpc("recurring_post_due", { p_org: org.data });
  return error ? err(error.message) : done("posted", Number(data ?? 0));
}

export async function setBudget(_: FinState, f: FormData): Promise<FinState> {
  const p = z.object({ org: uuid, month: z.string().regex(/^\d{4}-\d{2}$/), kind: z.enum(["income", "expense"]), category: z.enum(CATEGORIES),
    amount: z.string().transform((s) => Number(s.replace(/[,\s₪]/g, ""))).pipe(z.number().min(0).max(100000000)) })
    .safeParse({ org: f.get("org"), month: str(f, "month"), kind: f.get("kind"), category: f.get("category"), amount: str(f, "amount") });
  if (!p.success) return { error: "validation" };
  const s = await db(); if (!s) return { error: "forbidden" };
  const { error } = await s.from("budgets").upsert({ org_id: p.data.org, month: `${p.data.month}-01`, kind: p.data.kind, category: p.data.category,
    amount: Math.round(p.data.amount * 100) }, { onConflict: "org_id,month,kind,category" });
  return error ? err(error.message) : done("budgetSaved");
}
