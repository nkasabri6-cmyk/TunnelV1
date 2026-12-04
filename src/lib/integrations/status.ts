import "server-only";
import { createClient } from "@/lib/supabase/server";
import { INTEGRATIONS, type IntegrationKey, type Status } from "./catalog";

export type IntStatus = { status: Status; lastSuccess: string | null; lastError: string | null };

/** Real status per integration for a workspace — from actual calls and tests, never from "credentials saved". */
export async function workspaceStatuses(orgId: string, ai: boolean): Promise<Record<IntegrationKey, IntStatus>> {
  const supabase = await createClient();
  const out = Object.fromEntries(INTEGRATIONS.map((i) => [i.key, { status: i.availability === "planned" ? "unavailable" : "not_connected", lastSuccess: null, lastError: null }])) as Record<IntegrationKey, IntStatus>;
  out.maps = { status: "builtin", lastSuccess: null, lastError: null };
  if (ai) {
    const [{ data: keys }, { data: fails }] = await Promise.all([
      supabase.from("api_tokens").select("client, last_used_at, revoked_at, expires_at").eq("org_id", orgId),
      supabase.from("mcp_calls").select("error, at").eq("org_id", orgId).eq("ok", false).order("at", { ascending: false }).limit(1),
    ]);
    const live = ((keys ?? []) as { client: string; last_used_at: string | null; revoked_at: string | null; expires_at: string | null }[])
      .filter((k) => !k.revoked_at && (!k.expires_at || new Date(k.expires_at) > new Date()));
    for (const c of ["claude", "chatgpt", "other"] as const) {
      const ks = live.filter((k) => k.client === c);
      const used = ks.map((k) => k.last_used_at).filter(Boolean).sort().reverse()[0] ?? null;
      const key = c === "other" ? "mcp" : c;
      out[key] = { status: used && Date.now() - new Date(used).getTime() < 30 * 864e5 ? "connected" : ks.length ? "waiting" : "not_connected", lastSuccess: used, lastError: (fails ?? [])[0]?.error ?? null };
    }
  }
  const { data: scr } = await supabase.from("outdoor_screen_integrations").select("status, last_test_at, last_error").eq("org_id", orgId);
  const s = (scr ?? []) as { status: string; last_test_at: string | null; last_error: string | null }[];
  if (s.length) {
    const c = s.find((x) => x.status === "connected");
    out.screens = { status: c ? "connected" : s.some((x) => x.status === "failed") ? "failed" : "not_connected", lastSuccess: c?.last_test_at ?? null, lastError: s.find((x) => x.last_error)?.last_error ?? null };
  }
  // platform-run: shown as such to businesses
  out.email = { status: "unavailable", lastSuccess: null, lastError: null };
  out.payments = { status: "unavailable", lastSuccess: null, lastError: null };
  return out;
}
