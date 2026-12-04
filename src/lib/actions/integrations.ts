"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export type IntState = { error?: string; ok?: string; secret?: string } | null;
const uuid = z.uuid();
const err = (m: string) => (m.includes("forbidden") ? "forbidden" : m.includes("too many") ? "tooMany" : "failed");

/** New access key for Claude / ChatGPT / any MCP client. The secret comes back once and is never stored. */
export async function createKey(_: IntState, f: FormData): Promise<IntState> {
  if (!(await getUser())) return { error: "forbidden" };
  const p = z.object({ org: uuid, name: z.string().trim().min(2).max(60), client: z.enum(["claude", "chatgpt", "other"]), scope: z.enum(["read", "act"]), days: z.coerce.number().int().min(1).max(365) })
    .safeParse({ org: f.get("org"), name: f.get("name"), client: f.get("client"), scope: f.get("scope"), days: f.get("days") });
  if (!p.success) return { error: "failed" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_api_token", { p_org: p.data.org, p_name: p.data.name, p_client: p.data.client, p_scope: p.data.scope, p_days: p.data.days });
  if (error) return { error: err(error.message) };
  revalidatePath("/", "layout");
  return { ok: "done", secret: (data as { secret: string }).secret };
}

export async function revokeKey(_: IntState, f: FormData): Promise<IntState> {
  if (!(await getUser())) return { error: "forbidden" };
  const id = uuid.safeParse(f.get("id"));
  if (!id.success) return { error: "failed" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("revoke_api_token", { p_token: id.data });
  if (error) return { error: err(error.message) };
  revalidatePath("/", "layout");
  return { ok: "done" };
}

/** A person approves (runs it as themselves) or rejects an action the AI asked for. */
export async function decideAction(_: IntState, f: FormData): Promise<IntState> {
  if (!(await getUser())) return { error: "forbidden" };
  const id = uuid.safeParse(f.get("id"));
  if (!id.success) return { error: "failed" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_agent_action", { p_action: id.data, p_approve: f.get("approve") === "true" });
  if (error) return { error: err(error.message) };
  revalidatePath("/", "layout");
  return { ok: "done" };
}
