"use server";
import { z } from "zod";
import { getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

/** Saves the app's push token for the signed-in person (sending starts once Firebase / APNs are connected). */
export async function registerDevice(input: { platform: string; token: string; version?: string }) {
  const p = z.object({ platform: z.enum(["ios", "android"]), token: z.string().min(20).max(4096), version: z.string().max(40).optional() }).safeParse(input);
  if (!p.success || !(await getUser())) return { ok: false };
  const supabase = await createClient();
  const { error } = await supabase.rpc("register_push_device", { p_platform: p.data.platform, p_token: p.data.token, p_version: p.data.version ?? null });
  return { ok: !error };
}
