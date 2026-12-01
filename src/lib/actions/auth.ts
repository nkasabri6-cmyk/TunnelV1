"use server";
import { headers } from "next/headers";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { createClient } from "@/lib/supabase/server";
import { SITE_URL } from "@/lib/supabase/env";

export type AuthState = { error?: string; sentTo?: string } | null;

const creds = z.object({ email: z.email(), password: z.string().min(8).max(72) });

/** Only allow same-site relative paths as post-login destinations (no open redirects). */
function safeNext(raw: FormDataEntryValue | null) {
  const v = String(raw ?? "");
  return v.startsWith("/") && !v.startsWith("//") && !v.includes("\\") ? v : "/app";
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
  if (!parsed.success) return { error: "invalidCredentials" };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: error.code === "email_not_confirmed" ? "emailNotConfirmed" : "invalidCredentials" };
  redirect({ href: safeNext(form.get("next")), locale });
  return null;
}

export async function signUp(_: AuthState, form: FormData): Promise<AuthState> {
  const locale = (await getLocale()) as Locale;
  const parsed = creds.extend({ full_name: z.string().trim().min(2).max(120) }).safeParse({
    email: form.get("email"), password: form.get("password"), full_name: form.get("full_name"),
  });
  if (!parsed.success) return { error: "validation" };
  const next = safeNext(form.get("next"));
  const supabase = await createClient();
  // Closed beta: the database blocks the insert anyway; checking first gives a clear message.
  const { data: allowed } = await supabase.rpc("signup_allowed", { p_email: parsed.data.email });
  if (!allowed) return { error: "signupClosed" };
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.full_name, locale },
      emailRedirectTo: `${await origin()}/auth/confirm?next=${encodeURIComponent(`/${locale}${next}`)}`,
    },
  });
  if (error) return { error: error.code === "weak_password" ? "validation" : /database error|signup closed/i.test(error.message) ? "signupClosed" : "generic" };
  if (data.session) redirect({ href: next, locale }); // email confirmation disabled
  return { sentTo: parsed.data.email };
}

export async function signOut() {
  const locale = (await getLocale()) as Locale;
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect({ href: "/", locale });
}
