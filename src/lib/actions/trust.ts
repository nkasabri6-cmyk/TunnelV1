"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export type TrustState = { error?: string; ok?: string } | null;
const KINDS = ["work", "comment", "review", "conversation", "business", "offering"] as const;
const REASONS = ["spam", "offensive", "fake", "copyright", "scam", "other"] as const;

/** Report a piece of content to TUNNEL's moderators. */
export async function reportContent(_: TrustState, f: FormData): Promise<TrustState> {
  if (!(await getUser())) return { error: "signIn" };
  const p = z.object({ kind: z.enum(KINDS), target: z.uuid(), reason: z.enum(REASONS), note: z.string().trim().max(1000).optional() })
    .safeParse({ kind: f.get("kind"), target: f.get("target"), reason: f.get("reason"), note: f.get("note") || undefined });
  if (!p.success) return { error: "reason" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("report_content", { p_kind: p.data.kind, p_target: p.data.target, p_reason: p.data.reason, p_note: p.data.note ?? null });
  const r = data as { ok?: boolean; error?: string; already?: boolean } | null;
  if (error || !r?.ok) return { error: r?.error === "limit" ? "limit" : "failed" };
  return { ok: r.already ? "already" : "reported" };
}

/** A business blocks or unblocks a conversation. */
export async function blockConversation(_: TrustState, f: FormData): Promise<TrustState> {
  if (!(await getUser())) return { error: "signIn" };
  const p = z.object({ conv: z.uuid(), org: z.uuid() }).safeParse({ conv: f.get("conv"), org: f.get("org") });
  if (!p.success) return { error: "failed" };
  const block = f.get("block") === "true";
  const supabase = await createClient();
  const { error } = await supabase.rpc("block_conversation", { p_conv: p.data.conv, p_org: p.data.org, p_block: block });
  if (error) return { error: "failed" };
  revalidatePath("/[locale]/messages/[id]", "page");
  return { ok: block ? "blocked" : "unblocked" };
}

/** Moderator decision: hide the item or dismiss the report. */
export async function resolveReport(_: TrustState, f: FormData): Promise<TrustState> {
  if (!(await getUser())) return { error: "signIn" };
  const p = z.object({ id: z.uuid(), action: z.enum(["hide", "dismiss"]), note: z.string().trim().max(1000).optional() })
    .safeParse({ id: f.get("id"), action: f.get("action"), note: f.get("note") || undefined });
  if (!p.success) return { error: "failed" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("resolve_report", { p_report: p.data.id, p_action: p.data.action, p_note: p.data.note ?? null });
  if (error) return { error: error.message.includes("cannot hide") ? "cannotHide" : "failed" };
  revalidatePath("/[locale]/admin/reports", "page");
  return { ok: p.data.action === "hide" ? "hidden" : "dismissed" };
}
