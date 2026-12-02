"use server";
import { cookies } from "next/headers";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { createClient } from "@/lib/supabase/server";
import { DEMO_COOKIE, IS_DEMO, hasDemoPass } from "@/lib/demo/config";
import { DEMO_ACCOUNTS, landingHref } from "@/lib/demo/accounts";

export type DemoState = { error?: "unavailable" | "signin" | "reset" } | null;

/** Every demo action re-checks: demo deployment + the owner's private pass. Production never runs these. */
async function guard() {
  if (!IS_DEMO) return false;
  return hasDemoPass((await cookies()).get(DEMO_COOKIE)?.value);
}

/** One click: sign in as any demo account (shared demo password lives only in the demo deployment's env). */
export async function switchAccount(_: DemoState, form: FormData): Promise<DemoState> {
  if (!(await guard())) return { error: "unavailable" };
  const account = DEMO_ACCOUNTS.find((a) => a.key === form.get("account"));
  const password = process.env.DEMO_USER_PASSWORD ?? "";
  if (!account || password.length < 16) return { error: "unavailable" };
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  // The auth server can drop its first request after a demo reset (stale pooled connection) — retry briefly.
  let error: unknown = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    ({ error } = await supabase.auth.signInWithPassword({ email: account.email, password }));
    if (!error) break;
    await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
  }
  if (error) return { error: "signin" };
  const next = String(form.get("next") ?? "");
  const safe = /^\/(?!\/)[A-Za-z0-9/_?=&.%-]{0,200}$/.test(next) ? next : landingHref(account);
  redirect({ href: safe, locale: (await getLocale()) as Locale });
  return null;
}

/** Wipes all demo business data and rebuilds the linked scenario (users stay). */
export async function resetDemo(_: DemoState, form: FormData): Promise<DemoState> {
  if (!(await guard())) return { error: "unavailable" };
  if (form.get("confirm") !== "reset") return { error: "reset" };
  const supabase = await createClient();
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) {
    // reset runs as a demo user (the database only allows demo accounts to call it)
    const password = process.env.DEMO_USER_PASSWORD ?? "";
    const { error } = await supabase.auth.signInWithPassword({ email: DEMO_ACCOUNTS[0].email, password });
    if (error) return { error: "signin" };
  }
  const { error } = await supabase.rpc("demo_reset");
  if (error) return { error: "reset" };
  redirect({ href: "/demo?reset=1", locale: (await getLocale()) as Locale });
  return null;
}
