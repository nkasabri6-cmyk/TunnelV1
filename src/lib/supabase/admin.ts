import "server-only";
import { createClient as create } from "@supabase/supabase-js";
import { SUPABASE_URL } from "./env";

/**
 * Service-role client for trusted server jobs only (email dispatcher, delivery webhooks, unsubscribe links).
 * Never imported by client components; returns null when SUPABASE_SECRET_KEY isn't configured.
 */
export function adminClient() {
  const key = process.env.SUPABASE_SECRET_KEY ?? "";
  if (!key) return null;
  return create(SUPABASE_URL, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
