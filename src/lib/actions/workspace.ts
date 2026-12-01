"use server";
import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { createClient } from "@/lib/supabase/server";
import { getUser } from "@/lib/session";
import {
  BUSINESS_TYPES, dbErrorKey, splitList, vendorApplicationSchema, workspaceSchema,
} from "@/lib/domain/validation";

export type FormState = { error?: string; fields?: Record<string, string>; ok?: string; data?: Record<string, string> } | null;

const uuid = z.uuid();

function fieldErrors(issues: z.core.$ZodIssue[]) {
  const out: Record<string, string> = {};
  for (const i of issues) out[String(i.path[0] ?? "_")] = i.path[0] === "tax_id" ? "taxIdInvalid" : "validation";
  return out;
}

async function authed() {
  const user = await getUser();
  if (!user) throw new Error("auth required");
  return createClient();
}

export async function createWorkspace(_: FormState, form: FormData): Promise<FormState> {
  const locale = (await getLocale()) as Locale;
  const parsed = workspaceSchema.safeParse({
    name: form.get("name"), slug: form.get("slug"), businessTypes: form.getAll("businessTypes"),
  });
  if (!parsed.success) return { error: "validation", fields: fieldErrors(parsed.error.issues) };
  const supabase = await authed();
  const { data, error } = await supabase.rpc("create_organization", {
    p_name: parsed.data.name, p_slug: parsed.data.slug, p_business_types: parsed.data.businessTypes,
  });
  if (error) {
    const key = dbErrorKey(error.message);
    return { error: key, fields: key.startsWith("slug") ? { slug: key } : undefined };
  }
  const next = form.get("next") === "sell" ? "/sell" : "";
  redirect({ href: `/app/${(data as { slug: string }).slug}${next}`, locale });
  return null;
}

export async function updateWorkspace(_: FormState, form: FormData): Promise<FormState> {
  const orgId = uuid.parse(form.get("org_id"));
  const parsed = workspaceSchema.pick({ name: true, businessTypes: true }).safeParse({
    name: form.get("name"), businessTypes: form.getAll("businessTypes"),
  });
  if (!parsed.success) return { error: "validation", fields: fieldErrors(parsed.error.issues) };
  const supabase = await authed();
  const { error, count } = await supabase
    .from("organizations")
    .update({ name: parsed.data.name, business_types: parsed.data.businessTypes }, { count: "exact" })
    .eq("id", orgId);
  if (error || count === 0) return { error: error ? dbErrorKey(error.message) : "forbidden" };
  revalidatePath("/", "layout");
  return { ok: "saved" };
}

export async function inviteMember(_: FormState, form: FormData): Promise<FormState> {
  const parsed = z.object({ org_id: uuid, email: z.email(), role_id: uuid }).safeParse({
    org_id: form.get("org_id"), email: String(form.get("email") ?? "").trim().toLowerCase(), role_id: form.get("role_id"),
  });
  if (!parsed.success) return { error: "validation", fields: fieldErrors(parsed.error.issues) };
  const supabase = await authed();
  const { data, error } = await supabase.rpc("invite_member", {
    p_org: parsed.data.org_id, p_email: parsed.data.email, p_role: parsed.data.role_id,
  });
  if (error) return { error: dbErrorKey(error.message) };
  revalidatePath("/", "layout");
  const inv = data as { token: string; email: string };
  return { ok: "invited", data: { token: inv.token, email: inv.email } };
}

export async function revokeInvitation(form: FormData) {
  const id = uuid.parse(form.get("invitation_id"));
  const supabase = await authed();
  await supabase.from("invitations").update({ revoked_at: new Date().toISOString() }).eq("id", id);
  revalidatePath("/", "layout");
}

export async function changeMemberRole(form: FormData) {
  const supabase = await authed();
  await supabase.rpc("change_member_role", {
    p_org: uuid.parse(form.get("org_id")), p_user: uuid.parse(form.get("user_id")), p_role: uuid.parse(form.get("role_id")),
  });
  revalidatePath("/", "layout");
}

export async function removeMember(form: FormData) {
  const locale = (await getLocale()) as Locale;
  const user = await getUser();
  const target = uuid.parse(form.get("user_id"));
  const supabase = await authed();
  const { error } = await supabase.rpc("remove_member", { p_org: uuid.parse(form.get("org_id")), p_user: target });
  if (!error && target === user?.id) redirect({ href: "/app", locale });
  revalidatePath("/", "layout");
}

export async function acceptInvitation(form: FormData) {
  const locale = (await getLocale()) as Locale;
  const token = z.string().regex(/^[a-f0-9]{48}$/).parse(form.get("token"));
  const supabase = await authed();
  const { error } = await supabase.rpc("accept_invitation", { p_token: token });
  if (error) redirect({ href: `/invite/${token}?error=${dbErrorKey(error.message)}`, locale });
  redirect({ href: "/app", locale });
}

export async function submitVendorApplication(_: FormState, form: FormData): Promise<FormState> {
  const orgId = uuid.parse(form.get("org_id"));
  const raw = {
    legal_entity: form.get("legal_entity"),
    legal_name: form.get("legal_name"),
    tax_id: String(form.get("tax_id") ?? "").replace(/\D/g, ""),
    owner_name: form.get("owner_name"),
    contact_email: String(form.get("contact_email") ?? "").trim(),
    contact_phone: form.get("contact_phone"),
    business_types: form.getAll("business_types").filter((v) => (BUSINESS_TYPES as readonly string[]).includes(String(v))),
    category_ids: form.getAll("category_ids"),
    service_areas: splitList(form.get("service_areas")),
    portfolio_urls: splitList(form.get("portfolio_urls")),
    website: String(form.get("website") ?? "").trim(),
    about: String(form.get("about") ?? ""),
    accept_terms: form.get("accept_terms") === "on",
  };
  const parsed = vendorApplicationSchema.safeParse(raw);
  if (!parsed.success) return { error: "validation", fields: fieldErrors(parsed.error.issues) };
  const supabase = await authed();
  const { error } = await supabase.rpc("submit_vendor_application", { p_org: orgId, p: parsed.data });
  if (error) return { error: dbErrorKey(error.message) };
  revalidatePath("/", "layout");
  return { ok: "submitted" };
}
