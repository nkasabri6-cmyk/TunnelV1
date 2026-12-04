"use server";
import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export type ChatState = { error?: string; ok?: string } | null;
const refresh = () => revalidatePath("/[locale]/app/[org]/team-chat", "page");

export async function sendTeamMessage(_: ChatState, f: FormData): Promise<ChatState> {
  if (!(await getUser())) return { error: "failed" };
  const p = z.object({ channel: z.uuid(), body: z.string().trim().min(1).max(4000) }).safeParse({ channel: f.get("channel"), body: f.get("body") });
  if (!p.success) return { error: "empty" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("send_team_message", { p_channel: p.data.channel, p_body: p.data.body });
  if (error) return { error: error.message.includes("too many") ? "tooMany" : "failed" };
  refresh(); return { ok: "sent" };
}

export async function createTeamChannel(_: ChatState, f: FormData): Promise<ChatState> {
  if (!(await getUser())) return { error: "failed" };
  const p = z.object({ org: z.uuid(), slug: z.string().min(1).max(60), name: z.string().trim().min(1).max(60) }).safeParse({ org: f.get("org"), slug: f.get("slug"), name: f.get("name") });
  if (!p.success) return { error: "name" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_team_channel", { p_org: p.data.org, p_name: p.data.name });
  if (error) return { error: error.code === "23505" ? "duplicate" : error.message.includes("forbidden") ? "forbidden" : "failed" };
  redirect({ href: `/app/${p.data.slug}/team-chat?c=${data}`, locale: (await getLocale()) as Locale });
  return { ok: "created" };
}

/** Opens (creating on first use) the chat of a project. */
export async function openProjectChat(f: FormData) {
  const p = z.object({ project: z.uuid(), slug: z.string().min(1).max(60) }).safeParse({ project: f.get("project"), slug: f.get("slug") });
  if (!p.success || !(await getUser())) return;
  const supabase = await createClient();
  const { data } = await supabase.rpc("project_channel", { p_project: p.data.project });
  if (!data) return;
  redirect({ href: `/app/${p.data.slug}/team-chat?c=${data}`, locale: (await getLocale()) as Locale });
}
