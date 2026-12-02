"use server";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { createClient } from "@/lib/supabase/server";
import { SITE_URL } from "@/lib/supabase/env";
import { getProfile, isStaff } from "@/lib/session";
import { BUSINESS_TYPES, SLUG_RE, dbErrorKey, isValidIsraeliId } from "@/lib/domain/validation";

export type ApplyState = { error?: string; done?: boolean; values?: Record<string, string | string[]> } | null;
export type AppAdminState = { error?: string; ok?: boolean; link?: string } | null;

const ENTITIES = ["exempt_dealer", "licensed_dealer", "company", "nonprofit", "other"] as const;
const SELLER_TYPES = BUSINESS_TYPES.filter((b) => b !== "customer") as [string, ...string[]];

/** Public application form (no account). A honeypot field catches simple bots. */
export async function submitApplication(_: ApplyState, form: FormData): Promise<ApplyState> {
  const locale = (await getLocale()) as Locale;
  const raw = {
    business_name: String(form.get("business_name") ?? ""), contact_name: String(form.get("contact_name") ?? ""),
    email: String(form.get("email") ?? ""), phone: String(form.get("phone") ?? ""), area: String(form.get("area") ?? ""),
    website: String(form.get("website") ?? ""), about: String(form.get("about") ?? ""),
    legal_entity: String(form.get("legal_entity") ?? ""), tax_id: String(form.get("tax_id") ?? "").replace(/\D/g, ""),
    business_types: form.getAll("business_types").map(String), category_ids: form.getAll("category_ids").map(String),
  };
  if (String(form.get("company_site") ?? "")) return { done: true }; // honeypot: pretend success
  const parsed = z.object({
    business_name: z.string().trim().min(2).max(120), contact_name: z.string().trim().min(2).max(120),
    email: z.email(), phone: z.string().trim().regex(/^\+?[0-9 ()-]{9,20}$/),
    area: z.string().trim().max(80), website: z.union([z.literal(""), z.url().max(300)]), about: z.string().trim().max(2000),
    legal_entity: z.enum(ENTITIES), tax_id: z.string().regex(/^[0-9]{8,9}$/),
    business_types: z.array(z.enum(SELLER_TYPES)).min(1).max(5), category_ids: z.array(z.uuid()).min(1).max(20),
  }).safeParse(raw);
  const values = { ...raw };
  if (form.get("terms") !== "on") return { error: "termsRequired", values };
  if (!parsed.success) {
    const f = parsed.error.issues[0]?.path[0];
    return { error: f === "business_types" ? "chooseType" : f === "category_ids" ? "chooseCategory" : f === "tax_id" ? "taxIdInvalid" : "validation", values };
  }
  if (!isValidIsraeliId(parsed.data.tax_id)) return { error: "taxIdInvalid", values };
  const supabase = await createClient();
  const d = parsed.data;
  const { error } = await supabase.rpc("submit_business_application", {
    p_business_name: d.business_name, p_contact_name: d.contact_name, p_email: d.email, p_phone: d.phone,
    p_business_types: d.business_types, p_category_ids: d.category_ids, p_area: d.area, p_website: d.website, p_about: d.about,
    p_legal_entity: d.legal_entity, p_tax_id: d.tax_id, p_locale: locale,
  });
  if (error) return { error: dbErrorKey(error.message), values };
  return { done: true };
}

async function staff() {
  const p = await getProfile();
  if (!isStaff(p, ["admin", "support"])) throw new Error("forbidden"); // the database checks again
  return createClient();
}

async function origin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  return host ? `${h.get("x-forwarded-proto") ?? "https"}://${host}` : SITE_URL;
}

const id = z.uuid();

export async function reviewApplication(_: AppAdminState, form: FormData): Promise<AppAdminState> {
  const p = z.object({ app: id, status: z.enum(["in_review", "needs_info", "approved", "rejected", "suspended"]), note: z.string().trim().max(2000) })
    .safeParse({ app: form.get("app"), status: form.get("status"), note: form.get("note") ?? "" });
  if (!p.success) return { error: "validation" };
  if (["needs_info", "rejected", "suspended"].includes(p.data.status) && !p.data.note) return { error: "noteRequired" };
  const supabase = await staff();
  const { error } = await supabase.rpc("review_business_application", { p_app: p.data.app, p_status: p.data.status, p_note: p.data.note || null });
  if (error) return { error: dbErrorKey(error.message) };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function noteApplication(_: AppAdminState, form: FormData): Promise<AppAdminState> {
  const p = z.object({ app: id, note: z.string().trim().min(1).max(2000) }).safeParse({ app: form.get("app"), note: form.get("note") });
  if (!p.success) return { error: "validation" };
  const supabase = await staff();
  const { error } = await supabase.rpc("note_business_application", { p_app: p.data.app, p_note: p.data.note });
  if (error) return { error: dbErrorKey(error.message) };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function assignApplication(_: AppAdminState, form: FormData): Promise<AppAdminState> {
  const p = z.object({ app: id, user: z.union([z.uuid(), z.literal("")]) }).safeParse({ app: form.get("app"), user: form.get("user") ?? "" });
  if (!p.success) return { error: "validation" };
  const supabase = await staff();
  const { error } = await supabase.rpc("assign_business_application", { p_app: p.data.app, p_user: p.data.user || null });
  if (error) return { error: dbErrorKey(error.message) };
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * Issue or resend the one-time invite. Without an email service the link is shown to staff once
 * (in Production nothing is sent until an email provider is approved).
 */
export async function inviteApplicant(_: AppAdminState, form: FormData): Promise<AppAdminState> {
  const p = id.safeParse(form.get("app"));
  if (!p.success) return { error: "validation" };
  const supabase = await staff();
  const { data: token, error } = await supabase.rpc("issue_business_invite", { p_app: p.data });
  if (error || !token) return { error: dbErrorKey(error?.message) };
  const { data: app } = await supabase.from("business_applications").select("locale").eq("id", p.data).single();
  revalidatePath("/", "layout");
  return { ok: true, link: `${await origin()}/${app?.locale ?? "he"}/join/${token}` };
}

export async function cancelInvite(_: AppAdminState, form: FormData): Promise<AppAdminState> {
  const p = id.safeParse(form.get("app"));
  if (!p.success) return { error: "validation" };
  const supabase = await staff();
  const { error } = await supabase.rpc("cancel_business_invite", { p_app: p.data });
  if (error) return { error: dbErrorKey(error.message) };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function saveOnboardingSettings(_: AppAdminState, form: FormData): Promise<AppAdminState> {
  const p = z.object({ ttl: z.coerce.number().int().min(1).max(30) }).safeParse({ ttl: form.get("ttl") });
  if (!p.success) return { error: "validation" };
  const supabase = await staff();
  const { error } = await supabase.rpc("save_onboarding_settings", { p_ttl: p.data.ttl, p_require_tax: form.get("require_tax") === "on" });
  if (error) return { error: dbErrorKey(error.message) };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** The applicant redeems the invite: creates the business workspace and goes to its onboarding. */
export async function acceptBusinessInvite(_: AppAdminState, form: FormData): Promise<AppAdminState> {
  const locale = (await getLocale()) as Locale;
  const p = z.object({ token: z.string().regex(/^[0-9a-f]{64}$/), slug: z.string().trim().toLowerCase().regex(SLUG_RE) })
    .safeParse({ token: form.get("token"), slug: form.get("slug") });
  if (!p.success) return { error: "slugInvalid" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("accept_business_invite", { p_token: p.data.token, p_slug: p.data.slug });
  if (error || !data) return { error: dbErrorKey(error?.message) };
  redirect({ href: `/app/${(data as { slug: string }).slug}/onboarding`, locale });
  return null;
}
