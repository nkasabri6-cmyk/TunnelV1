"use server";
import { headers } from "next/headers";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { createClient } from "@/lib/supabase/server";
import { SITE_URL } from "@/lib/supabase/env";

export type AuthState = { error?: string; sentTo?: string; values?: Record<string, string> } | null;

/** Keep what the person typed (never the password) so an error does not wipe the form. */
const keep = (form: FormData, ...names: string[]) => Object.fromEntries(names.map((n) => [n, String(form.get(n) ?? "").slice(0, 200)]));

const creds = z.object({ email: z.email(), password: z.string().min(8).max(72) });

/** Only allow same-site relative paths as post-login destinations (no open redirects). */
function safeNext(raw: FormDataEntryValue | null) {
  const v = String(raw ?? "");
  return v.startsWith("/") && !v.startsWith("//") && !v.includes("\\") ? v : "/";
}

async function origin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  return host ? `${proto}://${host}` : SITE_URL;
}

export async function signIn(_: AuthState, form: FormData): Promise<AuthState> {
  const locale = (await getLocale()) as Locale;
  const parsed = creds.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { error: "invalidCredentials", values: keep(form, "email") };
  const supabase = await createClient();
  const { data: signed, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: error.code === "email_not_confirmed" ? "emailNotConfirmed" : "invalidCredentials", values: keep(form, "email") };
  // with no explicit destination: customers land in the marketplace, business people in their Business Center
  let dest = form.get("next") ? safeNext(form.get("next")) : null;
  if (!dest) {
    const { data: orgs } = await supabase.from("memberships").select("organizations(business_types)").eq("user_id", signed.user.id);
    const business = ((orgs ?? []) as unknown as { organizations: { business_types: string[] } | null }[])
      .some((m) => (m.organizations?.business_types ?? []).some((b) => b !== "customer"));
    dest = business ? "/app" : "/";
  }
  // accounts with two-step verification finish the second step first
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal && aal.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
    redirect({ href: `/mfa?next=${encodeURIComponent(dest)}`, locale });
    return null;
  }
  redirect({ href: dest, locale });
  return null;
}

/** Password reset: always answers the same way (no hint whether the email has an account). */
export async function requestReset(_: AuthState, form: FormData): Promise<AuthState> {
  const locale = (await getLocale()) as Locale;
  const email = z.email().safeParse(String(form.get("email") ?? "").trim());
  if (!email.success) return { error: "validation" };
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(email.data, { redirectTo: `${await origin()}/auth/confirm?next=${encodeURIComponent(`/${locale}/reset`)}` });
  return { sentTo: email.data };
}

/** Set a new password (the recovery link signed the person in). */
export async function updatePassword(_: AuthState, form: FormData): Promise<AuthState> {
  const locale = (await getLocale()) as Locale;
  const pw = z.string().min(8).max(72).safeParse(form.get("password"));
  if (!pw.success) return { error: "validation" };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "resetExpired" };
  const { error } = await supabase.auth.updateUser({ password: pw.data });
  if (error) return { error: error.code === "same_password" ? "samePassword" : "validation" };
  redirect({ href: "/", locale });
  return null;
}

export async function signUp(_: AuthState, form: FormData): Promise<AuthState> {
  const locale = (await getLocale()) as Locale;
  const parsed = creds.extend({ full_name: z.string().trim().min(2).max(120), phone: z.string().trim().regex(/^\+?[0-9 ()-]{9,20}$/), terms: z.literal("on") }).safeParse({
    email: form.get("email"), password: form.get("password"), full_name: form.get("full_name"), phone: form.get("phone"), terms: form.get("terms"),
  });
  const values = keep(form, "full_name", "phone", "email");
  if (!parsed.success) return { error: form.get("terms") !== "on" ? "termsRequired" : "validation", values };
  const next = safeNext(form.get("next"));
  const supabase = await createClient();
  // Closed beta: the database blocks the insert anyway; checking first gives a clear message.
  const { data: allowed } = await supabase.rpc("signup_allowed", { p_email: parsed.data.email });
  if (!allowed) return { error: "signupClosed", values };
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.full_name, phone: parsed.data.phone, locale },
      emailRedirectTo: `${await origin()}/auth/confirm?next=${encodeURIComponent(`/${locale}${next}`)}`,
    },
  });
  if (error) return { error: error.code === "weak_password" ? "validation" : /database error|signup closed/i.test(error.message) ? "signupClosed" : "generic", values };
  if (data.session) redirect({ href: next, locale }); // email confirmation disabled
  return { sentTo: parsed.data.email };
}

export async function signOut() {
  const locale = (await getLocale()) as Locale;
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect({ href: "/", locale });
}
