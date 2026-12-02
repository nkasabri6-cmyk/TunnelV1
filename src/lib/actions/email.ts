"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getProfile, getUser, isStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { adminClient } from "@/lib/supabase/admin";
import { IS_DEMO } from "@/lib/demo/config";
import { dispatchQueue } from "@/lib/email/dispatch";
import { resendDomain, resendKey } from "@/lib/email/resend";
import { samplePayload, type Locale } from "@/lib/email/render";
import { TOPICS } from "@/lib/email/catalog";
import { checkUnsubscribe } from "@/lib/email/links";

export type EmailState = { error?: string; ok?: boolean; info?: string } | null;
const LOCALES = ["he", "ar", "en"] as const;
const KEY = z.string().regex(/^[a-z][a-z0-9_.]{2,60}$/);

async function admin(roles: ("admin" | "support")[] = ["admin"]) {
  const p = await getProfile();
  return isStaff(p, roles) ? p : null;
}
const done = (path = "/admin/email") => { revalidatePath(path, "layout"); return { ok: true } as EmailState; };

/** Save edited content as a new version (the previous ones stay for restore). */
export async function saveTemplate(_: EmailState, f: FormData): Promise<EmailState> {
  const p = await admin();
  if (!p) return { error: "forbidden" };
  const parsed = z.object({
    key: KEY, locale: z.enum(LOCALES), subject: z.string().trim().min(2).max(200), preheader: z.string().trim().max(200),
    heading: z.string().trim().min(2).max(200), body: z.string().trim().min(2).max(6000), cta_label: z.string().trim().max(60),
    cta_path: z.union([z.literal(""), z.string().regex(/^\/[^\s]{0,299}$/)]),
  }).safeParse(Object.fromEntries(["key", "locale", "subject", "preheader", "heading", "body", "cta_label", "cta_path"].map((k) => [k, String(f.get(k) ?? "")])));
  if (!parsed.success) return { error: "validation" };
  const d = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.from("email_template_versions").insert({
    template_key: d.key, locale: d.locale, subject: d.subject, preheader: d.preheader || null, heading: d.heading, body: d.body,
    cta_label: d.cta_label || null, cta_path: d.cta_label ? d.cta_path || null : null, source: "edited", created_by: p.id,
  });
  return error ? { error: "saveFailed" } : done();
}

/** Bring back version 1 (the original) or any older version as a new current version. */
export async function restoreVersion(_: EmailState, f: FormData): Promise<EmailState> {
  const p = await admin();
  if (!p) return { error: "forbidden" };
  const key = KEY.safeParse(f.get("key")), locale = z.enum(LOCALES).safeParse(f.get("locale")), version = z.coerce.number().int().min(1).safeParse(f.get("version"));
  if (!key.success || !locale.success || !version.success) return { error: "validation" };
  const supabase = await createClient();
  const { data: v } = await supabase.from("email_template_versions").select("subject,preheader,heading,body,cta_label,cta_path")
    .eq("template_key", key.data).eq("locale", locale.data).eq("version", version.data).single();
  if (!v) return { error: "notFound" };
  const { error } = await supabase.from("email_template_versions").insert({ ...v, template_key: key.data, locale: locale.data, source: "restored", created_by: p.id });
  return error ? { error: "saveFailed" } : done();
}

export async function toggleTemplate(_: EmailState, f: FormData): Promise<EmailState> {
  if (!(await admin())) return { error: "forbidden" };
  const key = KEY.safeParse(f.get("key"));
  if (!key.success) return { error: "validation" };
  const supabase = await createClient();
  const { data, error } = await supabase.from("email_templates").update({ enabled: f.get("enabled") === "true" }).eq("key", key.data).eq("essential", false).select("key");
  return error || !data?.length ? { error: "essentialLocked" } : done();
}

/** Queue a test to the admin's own address with sample data. In the demo (and until connected) it is never sent. */
export async function sendTest(_: EmailState, f: FormData): Promise<EmailState> {
  if (!(await admin())) return { error: "forbidden" };
  const key = KEY.safeParse(f.get("key")), locale = z.enum(LOCALES).safeParse(f.get("locale"));
  if (!key.success || !locale.success) return { error: "validation" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("email_queue_test", { p_template: key.data, p_locale: locale.data, p_payload: samplePayload(locale.data as Locale) });
  if (error) return { error: "saveFailed" };
  const r = await dispatchQueue();
  revalidatePath("/admin/email", "layout");
  return { ok: true, info: r.reason ?? (r.sent ? "sent" : "queued") };
}

export async function retryEmail(_: EmailState, f: FormData): Promise<EmailState> {
  if (!(await admin(["admin", "support"]))) return { error: "forbidden" };
  const id = z.uuid().safeParse(f.get("id"));
  if (!id.success) return { error: "validation" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("email_retry", { p_id: id.data });
  if (error) return { error: error.message.includes("suppressed") ? "addressSuppressed" : "cannotRetry" };
  return done();
}

export async function processQueue(): Promise<EmailState> {
  if (!(await admin())) return { error: "forbidden" };
  const r = await dispatchQueue();
  revalidatePath("/admin/email", "layout");
  return { ok: r.ok, info: r.reason ?? `sent:${r.sent ?? 0}` };
}

/** Real connection test against Resend. Only a successful answer with a verified domain marks the service as connected. */
export async function testConnection(): Promise<EmailState> {
  if (!(await admin())) return { error: "forbidden" };
  if (IS_DEMO) return { error: "demoNoConnection" };
  if (!resendKey()) return { error: "noApiKey" };
  const db = adminClient();
  if (!db) return { error: "noServiceKey" };
  const { data: s } = await db.from("email_settings").select("domain").single();
  if (!s?.domain) return { error: "noDomain" };
  const r = await resendDomain(s.domain);
  const now = new Date().toISOString();
  if (!r.ok) {
    await db.from("email_settings").update({ status: "failed", last_error: r.error, last_test_at: now, sending_enabled: false }).eq("id", true);
  } else {
    const verified = r.status === "verified";
    await db.from("email_settings").update({ status: verified ? "connected" : "failed", last_error: verified ? null : `domain ${r.status}`,
      last_test_at: now, domain_records: r.records, ...(verified ? {} : { sending_enabled: false }) }).eq("id", true);
  }
  revalidatePath("/admin/email", "layout");
  return r.ok && r.status === "verified" ? { ok: true } : { error: "testFailed", info: r.ok ? r.status : r.error };
}

export async function saveSettings(_: EmailState, f: FormData): Promise<EmailState> {
  if (!(await admin())) return { error: "forbidden" };
  const from = z.string().trim().regex(/^[^<>\n]{1,60} <[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+>$/);
  const parsed = z.object({
    domain: z.union([z.literal(""), z.string().trim().toLowerCase().regex(/^[a-z0-9.-]{3,120}$/)]),
    from_notifications: from, from_orders: from, from_billing: from, from_marketing: from, from_support: from, from_security: from,
    reply_to: z.email(), support_phone: z.string().trim().max(30), rate_per_minute: z.coerce.number().int().min(1).max(600),
  }).safeParse(Object.fromEntries(["domain", "from_notifications", "from_orders", "from_billing", "from_marketing", "from_support", "from_security", "reply_to", "support_phone", "rate_per_minute"].map((k) => [k, String(f.get(k) ?? "")])));
  if (!parsed.success) return { error: "validation", info: String(parsed.error.issues[0]?.path[0] ?? "") };
  const supabase = await createClient();
  const { error } = await supabase.from("email_settings").update({ ...parsed.data, domain: parsed.data.domain || null }).eq("id", true);
  return error ? { error: "saveFailed" } : done();
}

/** Master switch. The database refuses to turn it on until a real connection test succeeded. */
export async function setSending(_: EmailState, f: FormData): Promise<EmailState> {
  if (!(await admin())) return { error: "forbidden" };
  if (IS_DEMO) return { error: "demoNoConnection" };
  const supabase = await createClient();
  const { error } = await supabase.from("email_settings").update({ sending_enabled: f.get("on") === "true" }).eq("id", true);
  return error ? { error: "notConnected" } : done();
}

export async function addSuppression(_: EmailState, f: FormData): Promise<EmailState> {
  const p = await admin(["admin", "support"]);
  if (!p) return { error: "forbidden" };
  const email = z.email().safeParse(String(f.get("email") ?? "").trim().toLowerCase());
  if (!email.success) return { error: "validation" };
  const supabase = await createClient();
  const { error } = await supabase.from("email_suppressions").insert({ email: email.data, reason: "manual", note: String(f.get("note") ?? "").slice(0, 300) || null, created_by: p.id });
  return error ? { error: "saveFailed" } : done();
}

export async function removeSuppression(_: EmailState, f: FormData): Promise<EmailState> {
  if (!(await admin(["admin", "support"]))) return { error: "forbidden" };
  const supabase = await createClient();
  const { error } = await supabase.from("email_suppressions").delete().eq("email", String(f.get("email") ?? ""));
  return error ? { error: "saveFailed" } : done();
}

// ---------------------------------------------------------------- users

/** Notification preferences: one checkbox per topic × channel; marketing consent separately. */
export async function savePreferences(_: EmailState, f: FormData): Promise<EmailState> {
  const user = await getUser();
  if (!user) return { error: "forbidden" };
  const supabase = await createClient();
  const now = new Date().toISOString();
  const rows = TOPICS.filter((t) => t !== "marketing").flatMap((topic) =>
    (["email", "in_app", "push"] as const).map((channel) => ({ user_id: user.id, topic, channel, enabled: f.get(`${topic}:${channel}`) === "on", updated_at: now })));
  const [{ error: e1 }, { error: e2 }] = await Promise.all([
    supabase.from("notification_preferences").upsert(rows),
    supabase.from("marketing_consents").upsert({ user_id: user.id, consent: f.get("marketing") === "on", source: "settings", updated_at: now }),
  ]);
  if (e1 || e2) return { error: "saveFailed" };
  revalidatePath("/account/notifications");
  return { ok: true };
}

export async function markNotificationsRead(): Promise<EmailState> {
  const user = await getUser();
  if (!user) return { error: "forbidden" };
  const supabase = await createClient();
  await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", user.id).is("read_at", null);
  revalidatePath("/notifications");
  return { ok: true };
}

/** One-click unsubscribe from a signed link (no sign-in needed). Operational mail is not affected. */
export async function unsubscribe(userId: string, token: string): Promise<boolean> {
  if (!z.uuid().safeParse(userId).success || !(await checkUnsubscribe(userId, token))) return false;
  const db = adminClient();
  if (!db) return false;
  const { error } = await db.from("marketing_consents").upsert({ user_id: userId, consent: false, source: "unsubscribe_link", updated_at: new Date().toISOString() });
  return !error;
}
