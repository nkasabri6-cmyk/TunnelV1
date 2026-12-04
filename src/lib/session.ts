import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { createClient } from "./supabase/server";
import type { BusinessType } from "./domain/validation";

export type Profile = {
  id: string;
  email: string;
  full_name: string | null;
  locale: Locale;
  platform_role: "none" | "super_admin" | "admin" | "support" | "finance" | "moderator";
  last_org_id: string | null;
  /** M45: set when TUNNEL staff suspended the account (absent before that migration). */
  suspended_at?: string | null;
};

export type Workspace = {
  id: string;
  slug: string;
  name: string;
  business_types: BusinessType[];
  status: "active" | "suspended";
  vendor_status: "none" | "pending" | "needs_info" | "approved" | "rejected" | "suspended";
  role_key: string;
  permissions: string[];
};

/** Verified user (auth.getUser hits the Auth server; never trust getSession on the server). */
export const getUser = cache(async () => {
  const supabase = await createClient();
  // A transient auth-server failure (5xx / network) must not look like "signed out": retry briefly.
  // A real "no session" or invalid token (4xx) returns null immediately.
  for (let attempt = 0; ; attempt++) {
    const { data, error } = await supabase.auth.getUser();
    if (data.user) return data.user;
    const status = (error as { status?: number } | null)?.status;
    const transient = !!error && (status === undefined || status === 0 || status >= 500);
    if (!transient || attempt >= 2) return null;
    await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
  }
});

export const getProfile = cache(async (): Promise<Profile | null> => {
  const user = await getUser();
  if (!user) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();
  return (data as Profile) ?? null;
});

export async function requireProfile(locale: Locale, next?: string): Promise<Profile> {
  const profile = await getProfile();
  if (!profile) {
    redirect({ href: next ? `/login?next=${encodeURIComponent(next)}` : "/login", locale });
  }
  if (profile!.suspended_at) redirect({ href: "/suspended", locale });
  // Two-step verification: an account with an authenticator must finish the second step before anything else.
  if (await needsSecondStep()) redirect({ href: `/mfa?next=${encodeURIComponent(next ?? "/account")}`, locale });
  return profile!;
}

export const needsSecondStep = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  return !!data && data.nextLevel === "aal2" && data.currentLevel !== "aal2";
});

export const getMyWorkspaces = cache(async (): Promise<Workspace[]> => {
  const user = await getUser();
  if (!user) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("memberships")
    .select("organizations(id,slug,name,business_types,status,vendor_status), org_roles(key,permissions)")
    .eq("user_id", user.id);
  type Row = {
    organizations: Omit<Workspace, "role_key" | "permissions"> | null;
    org_roles: { key: string; permissions: string[] } | null;
  };
  return ((data ?? []) as unknown as Row[])
    .filter((r) => r.organizations && r.org_roles)
    .map((r) => ({ ...r.organizations!, role_key: r.org_roles!.key, permissions: r.org_roles!.permissions }))
    .sort((a, b) => a.name.localeCompare(b.name));
});

/** Resolves a workspace the user belongs to, or 404 (never reveals that another tenant's slug exists). */
export async function requireWorkspace(locale: Locale, slug: string) {
  const profile = await requireProfile(locale, `/app/${slug}`);
  const ws = (await getMyWorkspaces()).find((w) => w.slug === slug);
  if (!ws) notFound();
  return { profile, ws, can: (perm: string) => can(ws, perm) };
}

export function can(ws: Pick<Workspace, "role_key" | "permissions" | "status">, perm: string) {
  if (ws.status !== "active") return false;
  return ws.role_key === "owner" || ws.permissions.includes("*") || ws.permissions.includes(perm);
}

export function isStaff(p: Profile | null, roles?: Profile["platform_role"][]) {
  if (!p || p.platform_role === "none") return false;
  return p.platform_role === "super_admin" || !roles || roles.includes(p.platform_role);
}

export async function requireStaff(locale: Locale, roles?: Profile["platform_role"][]) {
  const profile = await requireProfile(locale, "/admin");
  if (!isStaff(profile, roles)) notFound();
  return profile;
}
