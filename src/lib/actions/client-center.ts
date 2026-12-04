"use server";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

/** Client center actions (M43). Public actions (portal, signing) take the private token instead of a session. */
export type CCState = { error?: string; ok?: string; path?: string } | null;
const uuid = z.uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const STAGES = ["new", "qualified", "proposal", "negotiation", "won", "lost"] as const;
const ils = z.string().transform((s) => Number(s.replace(/[,\s₪]/g, "") || "0")).pipe(z.number().min(0).max(100000000)).transform((n) => Math.round(n * 100));
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const opt = (v: FormDataEntryValue | null) => (uuid.safeParse(v).success ? String(v) : null);
const done = (ok: string, path?: string): CCState => { revalidatePath("/", "layout"); return { ok, path }; };
const err = (m: string): CCState => {
  const map: [string, string][] = [["locked", "locked"], ["consent", "consent"], ["name required", "name"], ["not open", "notOpen"], ["already decided", "decided"],
    ["already renewed", "renewed"], ["only signed", "notSigned"], ["invalid link", "invalidLink"], ["expired", "expired"], ["invalid color", "color"],
    ["invalid plan item", "planItem"], ["unknown plan item", "planItem"], ["approved by the client", "approvedLocked"], ["text changed", "textChanged"],
    ["duplicate key", "duplicate"], ["row-level", "forbidden"], ["forbidden", "forbidden"], ["another", "forbidden"], ["check constraint", "validation"]];
  return { error: map.find(([k]) => m.includes(k))?.[1] ?? "failed" };
};
async function db() {
  if (!(await getUser())) return null;
  return createClient();
}

// ------------------------------------------------------------------ pipeline
export async function saveDeal(_: CCState, f: FormData): Promise<CCState> {
  const p = z.object({ org: uuid, contact: uuid, title: z.string().min(2).max(160), value: ils, stage: z.enum(STAGES), expected: z.union([date, z.literal("")]) })
    .safeParse({ org: f.get("org"), contact: f.get("contact"), title: str(f, "title"), value: str(f, "value"), stage: f.get("stage") ?? "new", expected: str(f, "expected") });
  if (!p.success) return { error: "validation" };
  const s = await db(); if (!s) return { error: "forbidden" };
  const { error } = await s.from("deals").insert({ org_id: p.data.org, contact_id: p.data.contact, title: p.data.title, value: p.data.value, stage: p.data.stage,
    expected_close: p.data.expected || null, owner_id: (await getUser())!.id });
  return error ? err(error.message) : done("dealSaved");
}

export async function moveDeal(_: CCState, f: FormData): Promise<CCState> {
  const p = z.object({ id: uuid, stage: z.enum(STAGES), reason: z.string().max(300) }).safeParse({ id: f.get("id"), stage: f.get("stage"), reason: str(f, "reason") });
  if (!p.success) return { error: "validation" };
  const s = await db(); if (!s) return { error: "forbidden" };
  const { error, count } = await s.from("deals").update({ stage: p.data.stage, ...(p.data.stage === "lost" ? { lost_reason: p.data.reason || null } : {}) }, { count: "exact" }).eq("id", p.data.id);
  if (error) return err(error.message);
  return count ? done("moved") : { error: "forbidden" };
}

// ------------------------------------------------------------------ activity, brands
export async function addActivity(_: CCState, f: FormData): Promise<CCState> {
  const p = z.object({ org: uuid, contact: uuid, kind: z.enum(["note", "call", "meeting", "email", "whatsapp"]), body: z.string().min(1).max(2000) })
    .safeParse({ org: f.get("org"), contact: f.get("contact"), kind: f.get("kind"), body: str(f, "body") });
  if (!p.success) return { error: "validation" };
  const s = await db(); if (!s) return { error: "forbidden" };
  const { error } = await s.from("contact_activities").insert({ org_id: p.data.org, contact_id: p.data.contact, kind: p.data.kind, body: p.data.body, created_by: (await getUser())!.id });
  return error ? err(error.message) : done("activitySaved");
}

export async function saveBrand(_: CCState, f: FormData): Promise<CCState> {
  const colors = str(f, "colors").split(/[\s,]+/).filter(Boolean).map((c) => (c.startsWith("#") ? c : `#${c}`).toUpperCase());
  const p = z.object({ org: uuid, contact: uuid, name: z.string().min(1).max(120), voice: z.string().max(1000), colors: z.array(z.string().regex(/^#[0-9A-F]{6}$/)).max(8) })
    .safeParse({ org: f.get("org"), contact: f.get("contact"), name: str(f, "name"), voice: str(f, "voice"), colors });
  if (!p.success) return { error: p.error.issues.some((i) => i.path[0] === "colors") ? "color" : "validation" };
  const s = await db(); if (!s) return { error: "forbidden" };
  const { error } = await s.from("client_brands").insert({ org_id: p.data.org, contact_id: p.data.contact, name: p.data.name, voice: p.data.voice || null, colors: p.data.colors });
  return error ? err(error.message) : done("brandSaved");
}

export async function deleteBrand(_: CCState, f: FormData): Promise<CCState> {
  const id = uuid.safeParse(f.get("id")); if (!id.success) return { error: "validation" };
  const s = await db(); if (!s) return { error: "forbidden" };
  const { error, count } = await s.from("client_brands").delete({ count: "exact" }).eq("id", id.data);
  if (error) return err(error.message);
  return count ? done("deleted") : { error: "forbidden" };
}

// ------------------------------------------------------------------ contracts
export async function saveContract(_: CCState, f: FormData): Promise<CCState> {
  const id = f.get("id") ? uuid.safeParse(f.get("id")) : null;
  const p = z.object({ org: uuid, contact: uuid, title: z.string().min(2).max(160), terms: z.string().min(10).max(20000), starts: date, ends: z.union([date, z.literal("")]),
    fee: z.union([ils, z.literal(0)]), notice: z.coerce.number().int().min(0).max(180) })
    .safeParse({ org: f.get("org"), contact: f.get("contact"), title: str(f, "title"), terms: str(f, "terms"), starts: str(f, "starts"), ends: str(f, "ends"),
      fee: str(f, "fee"), notice: str(f, "notice") || "30" });
  if (!p.success || (id && !id.success)) return { error: "validation" };
  if (p.data.ends && p.data.ends < p.data.starts) return { error: "dates" };
  const row = { title: p.data.title, terms: p.data.terms, starts_on: p.data.starts, ends_on: p.data.ends || null, monthly_fee: p.data.fee || null,
    auto_renew: f.get("auto_renew") === "on", renewal_notice_days: p.data.notice, brand_id: opt(f.get("brand")) };
  const s = await db(); if (!s) return { error: "forbidden" };
  if (id?.success) {
    const { error, count } = await s.from("contracts").update(row, { count: "exact" }).eq("id", id.data);
    if (error) return err(error.message);
    return count ? done("contractSaved") : { error: "forbidden" };
  }
  const { error } = await s.from("contracts").insert({ ...row, org_id: p.data.org, contact_id: p.data.contact });
  return error ? err(error.message) : done("contractSaved");
}

export async function sendContract(_: CCState, f: FormData): Promise<CCState> {
  const id = uuid.safeParse(f.get("id")); if (!id.success) return { error: "validation" };
  const s = await db(); if (!s) return { error: "forbidden" };
  const { data, error } = await s.rpc("contract_send", { p_id: id.data });
  if (error) return err(error.message);
  return done("linkReady", `/${await getLocale()}/sign/${data}`);
}

export async function renewContract(_: CCState, f: FormData): Promise<CCState> {
  const id = uuid.safeParse(f.get("id")); if (!id.success) return { error: "validation" };
  const s = await db(); if (!s) return { error: "forbidden" };
  const { error } = await s.rpc("contract_renew", { p_id: id.data });
  return error ? err(error.message) : done("renewedDraft");
}

export async function cancelContract(_: CCState, f: FormData): Promise<CCState> {
  const id = uuid.safeParse(f.get("id")); if (!id.success) return { error: "validation" };
  const s = await db(); if (!s) return { error: "forbidden" };
  const { error, count } = await s.from("contracts").update({ status: "cancelled" }, { count: "exact" }).eq("id", id.data);
  if (error) return err(error.message);
  return count ? done("cancelled") : { error: "forbidden" };
}

// ------------------------------------------------------------------ service plans and usage
export async function savePlan(_: CCState, f: FormData): Promise<CCState> {
  const labels = f.getAll("item_label").map(String), qtys = f.getAll("item_qty").map(String);
  const items = labels.map((l, i) => ({ label: l.trim(), qty: Number(qtys[i]) })).filter((x) => x.label && x.qty > 0)
    .map((x, i) => ({ key: `i${i + 1}`, label: x.label.slice(0, 80), qty: x.qty }));
  const p = z.object({ org: uuid, contact: uuid, title: z.string().min(2).max(120), fee: ils, starts: date })
    .safeParse({ org: f.get("org"), contact: f.get("contact"), title: str(f, "title"), fee: str(f, "fee"), starts: str(f, "starts") });
  if (!p.success || items.length === 0) return { error: items.length ? "validation" : "planItem" };
  const s = await db(); if (!s) return { error: "forbidden" };
  const { error } = await s.from("service_plans").insert({ org_id: p.data.org, contact_id: p.data.contact, title: p.data.title, monthly_fee: p.data.fee,
    starts_on: `${p.data.starts.slice(0, 7)}-01`, items, brand_id: opt(f.get("brand")), contract_id: opt(f.get("contract")) });
  return error ? err(error.message) : done("planSaved");
}

export async function togglePlan(_: CCState, f: FormData): Promise<CCState> {
  const id = uuid.safeParse(f.get("id")); if (!id.success) return { error: "validation" };
  const s = await db(); if (!s) return { error: "forbidden" };
  const { error, count } = await s.from("service_plans").update({ active: f.get("active") === "true" }, { count: "exact" }).eq("id", id.data);
  if (error) return err(error.message);
  return count ? done("saved") : { error: "forbidden" };
}

export async function addUsage(_: CCState, f: FormData): Promise<CCState> {
  const p = z.object({ org: uuid, plan: uuid, month: z.string().regex(/^\d{4}-\d{2}$/), item: z.string().regex(/^[a-z0-9_]{1,30}$/), qty: z.coerce.number().positive().max(999),
    status: z.enum(["done", "pending"]), note: z.string().max(300) })
    .safeParse({ org: f.get("org"), plan: f.get("plan"), month: str(f, "month"), item: f.get("item"), qty: str(f, "qty") || "1", status: f.get("status") ?? "done", note: str(f, "note") });
  if (!p.success) return { error: "validation" };
  const s = await db(); if (!s) return { error: "forbidden" };
  const { error } = await s.from("plan_usage").insert({ org_id: p.data.org, plan_id: p.data.plan, month: `${p.data.month}-01`, item_key: p.data.item, qty: p.data.qty,
    status: p.data.status, note: p.data.note || null, created_by: (await getUser())!.id });
  return error ? err(error.message) : done("usageSaved");
}

export async function deleteUsage(_: CCState, f: FormData): Promise<CCState> {
  const id = uuid.safeParse(f.get("id")); if (!id.success) return { error: "validation" };
  const s = await db(); if (!s) return { error: "forbidden" };
  const { error, count } = await s.from("plan_usage").delete({ count: "exact" }).eq("id", id.data);
  if (error) return err(error.message);
  return count ? done("deleted") : { error: "approvedLocked" };
}

/** Bill the plan monthly through the finance center: a recurring income item that issues an invoice record each month. */
export async function planCharge(_: CCState, f: FormData): Promise<CCState> {
  const id = uuid.safeParse(f.get("id")); if (!id.success) return { error: "validation" };
  const s = await db(); if (!s) return { error: "forbidden" };
  const { data: plan } = await s.from("service_plans").select("id,org_id,contact_id,title,monthly_fee,starts_on,recurring_id").eq("id", id.data).maybeSingle();
  if (!plan) return { error: "forbidden" };
  if (plan.recurring_id) return { error: "duplicate" };
  if (!plan.monthly_fee) return { error: "noFee" };
  const today = new Date().toISOString().slice(0, 10);
  const next = plan.starts_on > today ? plan.starts_on : `${today.slice(0, 8)}01`;
  const { data: rec, error } = await s.from("recurring_items").insert({ org_id: plan.org_id, kind: "income", title: plan.title, amount: plan.monthly_fee,
    category: "services", contact_id: plan.contact_id, every: "month", next_date: next, issue_document: true }).select("id").single();
  if (error || !rec) return err(error?.message ?? "failed");
  const { error: e2 } = await s.from("service_plans").update({ recurring_id: rec.id }).eq("id", plan.id);
  return e2 ? err(e2.message) : done("chargeCreated");
}

// ------------------------------------------------------------------ portal (staff side)
export async function createPortalLink(_: CCState, f: FormData): Promise<CCState> {
  const id = uuid.safeParse(f.get("contact")); if (!id.success) return { error: "validation" };
  const s = await db(); if (!s) return { error: "forbidden" };
  const { data, error } = await s.rpc("portal_create_link", { p_contact: id.data });
  if (error) return err(error.message);
  return done("linkReady", `/${await getLocale()}/portal/${data}`);
}

export async function revokePortal(_: CCState, f: FormData): Promise<CCState> {
  const id = uuid.safeParse(f.get("contact")); if (!id.success) return { error: "validation" };
  const s = await db(); if (!s) return { error: "forbidden" };
  const { error } = await s.rpc("portal_revoke", { p_contact: id.data });
  return error ? err(error.message) : done("revoked");
}

// ------------------------------------------------------------------ public: signing and portal
const tokenOk = (t: string, prefix: string) => new RegExp(`^${prefix}_[a-f0-9]{64}$`).test(t);
async function ua() { return (await headers()).get("user-agent")?.slice(0, 400) ?? null; }

export async function signContract(_: CCState, f: FormData): Promise<CCState> {
  const token = str(f, "token"); if (!tokenOk(token, "ct")) return { error: "invalidLink" };
  const s = await createClient();
  const { data, error } = await s.rpc("contract_public_sign", { p_token: token, p_name: str(f, "name"), p_agree: f.get("agree") === "on",
    p_decision: f.get("decision") === "decline" ? "decline" : "sign", p_ua: await ua() });
  return error ? err(error.message) : { ok: String(data) };
}

export async function portalQuote(_: CCState, f: FormData): Promise<CCState> {
  const token = str(f, "token"); const doc = uuid.safeParse(f.get("doc"));
  if (!tokenOk(token, "pt") || !doc.success) return { error: "invalidLink" };
  const s = await createClient();
  const { data, error } = await s.rpc("portal_quote_decide", { p_token: token, p_doc: doc.data, p_decision: f.get("decision") === "rejected" ? "rejected" : "accepted", p_name: str(f, "name") });
  if (error) return err(error.message);
  redirect({ href: `/portal/${token}?done=${data}`, locale: (await getLocale()) as Locale });
  return null;
}

export async function portalSign(_: CCState, f: FormData): Promise<CCState> {
  const token = str(f, "token"); const c = uuid.safeParse(f.get("contract"));
  if (!tokenOk(token, "pt") || !c.success) return { error: "invalidLink" };
  const s = await createClient();
  const { data, error } = await s.rpc("portal_contract_sign", { p_token: token, p_contract: c.data, p_name: str(f, "name"), p_agree: f.get("agree") === "on",
    p_decision: f.get("decision") === "decline" ? "decline" : "sign", p_ua: await ua() });
  if (error) return err(error.message);
  redirect({ href: `/portal/${token}?done=${data}`, locale: (await getLocale()) as Locale });
  return null;
}

export async function portalApprove(_: CCState, f: FormData): Promise<CCState> {
  const token = str(f, "token"); const u = uuid.safeParse(f.get("usage"));
  if (!tokenOk(token, "pt") || !u.success) return { error: "invalidLink" };
  const s = await createClient();
  const { error } = await s.rpc("portal_usage_approve", { p_token: token, p_usage: u.data, p_name: str(f, "name") });
  if (error) return err(error.message);
  redirect({ href: `/portal/${token}?done=approved`, locale: (await getLocale()) as Locale });
  return null;
}
