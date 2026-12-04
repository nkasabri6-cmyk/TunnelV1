"use server";
import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { getProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

/** Super Admin actions (M45). Every function re-checks the staff role in the database. */
export type SAState = { error?: string; ok?: string } | null;
const uuid = z.uuid();
const ROLES = ["none", "super_admin", "admin", "support", "finance", "moderator"] as const;
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const err = (m: string): SAState => ({ error: [["own role", "ownRole"], ["last super admin", "lastSuper"], ["reason", "reason"], ["not yourself", "self"],
  ["forbidden", "forbidden"], ["names required", "names"], ["date", "version"], ["duplicate key", "duplicate"], ["slug", "slug"]].find(([k]) => m.includes(k))?.[1] ?? "failed" });
async function staff() {
  const p = await getProfile();
  if (!p || p.platform_role === "none") return null;
  return createClient();
}
const done = (ok: string): SAState => { revalidatePath("/", "layout"); return { ok }; };

export async function setRole(_: SAState, f: FormData): Promise<SAState> {
  const p = z.object({ user: uuid, role: z.enum(ROLES) }).safeParse({ user: f.get("user"), role: f.get("role") });
  if (!p.success) return { error: "validation" };
  const s = await staff(); if (!s) return { error: "forbidden" };
  const { error } = await s.rpc("admin_set_platform_role", { p_user: p.data.user, p_role: p.data.role });
  return error ? err(error.message) : done("roleSaved");
}

export async function suspendUser(_: SAState, f: FormData): Promise<SAState> {
  const p = z.object({ user: uuid, suspend: z.enum(["true", "false"]), reason: z.string().max(300) }).safeParse({ user: f.get("user"), suspend: f.get("suspend"), reason: str(f, "reason") });
  if (!p.success) return { error: "validation" };
  const s = await staff(); if (!s) return { error: "forbidden" };
  const { error } = await s.rpc("admin_suspend_user", { p_user: p.data.user, p_suspend: p.data.suspend === "true", p_reason: p.data.reason || null });
  return error ? err(error.message) : done(p.data.suspend === "true" ? "suspended" : "restored");
}

export async function setOrgStatus(_: SAState, f: FormData): Promise<SAState> {
  const p = z.object({ org: uuid, status: z.enum(["active", "suspended"]), reason: z.string().max(300) }).safeParse({ org: f.get("org"), status: f.get("status"), reason: str(f, "reason") });
  if (!p.success) return { error: "validation" };
  const s = await staff(); if (!s) return { error: "forbidden" };
  const { error } = await s.rpc("admin_set_org_status", { p_org: p.data.org, p_status: p.data.status, p_reason: p.data.reason || null });
  return error ? err(error.message) : done(p.data.status === "suspended" ? "suspended" : "restored");
}

/** Log why staff open a business's private data, then show it. */
export async function logAccess(_: SAState, f: FormData): Promise<SAState> {
  const p = z.object({ entity: z.enum(["order", "organization"]), id: uuid, org: uuid, reason: z.string().min(5).max(300) })
    .safeParse({ entity: f.get("entity"), id: f.get("id"), org: f.get("org"), reason: str(f, "reason") });
  if (!p.success) return { error: "reason" };
  const s = await staff(); if (!s) return { error: "forbidden" };
  const { error } = await s.rpc("staff_log_access", { p_entity: p.data.entity, p_id: p.data.id, p_org: p.data.org, p_reason: p.data.reason });
  if (error) return err(error.message);
  redirect({ href: `/admin/${p.data.entity === "order" ? "orders" : "businesses"}/${p.data.id}`, locale: (await getLocale()) as Locale });
  return null;
}

export async function saveCategory(_: SAState, f: FormData): Promise<SAState> {
  const id = f.get("id") ? uuid.safeParse(f.get("id")) : null;
  const p = z.object({ parent: z.union([uuid, z.literal("")]), slug: z.string().regex(/^[a-z0-9-]{2,60}$/).or(z.literal("")), he: z.string().min(2).max(80), ar: z.string().min(2).max(80),
    en: z.string().min(2).max(80), sort: z.coerce.number().int().min(0).max(10000) })
    .safeParse({ parent: str(f, "parent"), slug: str(f, "slug").toLowerCase(), he: str(f, "he"), ar: str(f, "ar"), en: str(f, "en"), sort: str(f, "sort") || "100" });
  if (!p.success || (id && !id.success)) return { error: "validation" };
  if (!id && !p.data.slug) return { error: "slug" };
  const s = await staff(); if (!s) return { error: "forbidden" };
  const { error } = await s.rpc("admin_save_category", { p_id: id?.success ? id.data : null, p_parent: p.data.parent || null, p_slug: p.data.slug || null,
    p_he: p.data.he, p_ar: p.data.ar, p_en: p.data.en, p_sort: p.data.sort, p_active: f.get("active") === "on" });
  return error ? err(error.message) : done("categorySaved");
}

export async function publishTerms(_: SAState, f: FormData): Promise<SAState> {
  const p = z.object({ doc: z.enum(["customer_terms", "vendor_agreement", "privacy", "cookies", "refunds", "commissions", "community"]), version: z.string().max(20) })
    .safeParse({ doc: f.get("doc"), version: str(f, "version") });
  if (!p.success) return { error: "validation" };
  const s = await staff(); if (!s) return { error: "forbidden" };
  const { error } = await s.rpc("admin_publish_terms", { p_doc: p.data.doc, p_version: p.data.version });
  return error ? err(error.message) : done("published");
}
