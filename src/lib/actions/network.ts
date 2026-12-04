"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export type NetState = { error?: string; ok?: string } | null;
const uuid = z.uuid();
const refresh = () => revalidatePath("/", "layout");

/** Appreciate (like) or un-appreciate a published work. */
export async function toggleLike(item: string, on: boolean): Promise<NetState> {
  const u = await getUser(); if (!u) return { error: "signIn" };
  if (!uuid.safeParse(item).success) return { error: "failed" };
  const supabase = await createClient();
  const { error } = on ? await supabase.from("work_likes").insert({ user_id: u.id, item_id: item }) : await supabase.from("work_likes").delete().eq("user_id", u.id).eq("item_id", item);
  if (error && !error.message.includes("duplicate")) return { error: "failed" };
  refresh(); return { ok: "done" };
}

export async function toggleFollow(org: string, on: boolean): Promise<NetState> {
  const u = await getUser(); if (!u) return { error: "signIn" };
  if (!uuid.safeParse(org).success) return { error: "failed" };
  const supabase = await createClient();
  const { error } = on ? await supabase.from("org_follows").insert({ user_id: u.id, org_id: org }) : await supabase.from("org_follows").delete().eq("user_id", u.id).eq("org_id", org);
  if (error && !error.message.includes("duplicate")) return { error: error.message.includes("row-level") ? "ownBusiness" : "failed" };
  refresh(); return { ok: "done" };
}

/** Save a work into one of my collections (created on the fly by name). */
export async function saveWork(_: NetState, f: FormData): Promise<NetState> {
  const u = await getUser(); if (!u) return { error: "signIn" };
  const item = uuid.safeParse(f.get("item")); const existing = String(f.get("collection") ?? ""); const name = String(f.get("name") ?? "").trim();
  if (!item.success) return { error: "failed" };
  const supabase = await createClient();
  let col = uuid.safeParse(existing).success ? existing : null;
  if (!col) {
    if (name.length < 1 || name.length > 60) return { error: "name" };
    const { data, error } = await supabase.from("work_collections").upsert({ user_id: u.id, name }, { onConflict: "user_id,name" }).select("id").single();
    if (error) return { error: "failed" };
    col = data.id;
  }
  const { error } = await supabase.from("work_saves").insert({ collection_id: col, item_id: item.data });
  if (error && !error.message.includes("duplicate")) return { error: "failed" };
  refresh(); return { ok: "saved" };
}

export async function removeSave(_: NetState, f: FormData): Promise<NetState> {
  if (!(await getUser())) return { error: "signIn" };
  const col = uuid.safeParse(f.get("collection")); const item = uuid.safeParse(f.get("item"));
  if (!col.success || !item.success) return { error: "failed" };
  const supabase = await createClient();
  await supabase.from("work_saves").delete().eq("collection_id", col.data).eq("item_id", item.data);
  refresh(); return { ok: "done" };
}

export async function addComment(_: NetState, f: FormData): Promise<NetState> {
  const u = await getUser(); if (!u) return { error: "signIn" };
  const item = uuid.safeParse(f.get("item")); const body = z.string().trim().min(2).max(1000).safeParse(f.get("body"));
  if (!item.success) return { error: "failed" };
  if (!body.success) return { error: "short" };
  const supabase = await createClient();
  const { error } = await supabase.from("work_comments").insert({ item_id: item.data, user_id: u.id, body: body.data });
  if (error) return { error: error.message.includes("too many") ? "tooMany" : error.message.includes("duplicate comment") ? "duplicate" : "failed" };
  refresh(); return { ok: "commented" };
}

export async function hideComment(_: NetState, f: FormData): Promise<NetState> {
  if (!(await getUser())) return { error: "signIn" };
  const id = uuid.safeParse(f.get("id")); if (!id.success) return { error: "failed" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("hide_work_comment", { p_comment: id.data, p_hidden: f.get("hidden") !== "false" });
  if (error) return { error: "failed" };
  refresh(); return { ok: "done" };
}

/** Owner credits a partner business on a work; the partner accepts or declines. */
export async function addCredit(_: NetState, f: FormData): Promise<NetState> {
  if (!(await getUser())) return { error: "signIn" };
  const item = uuid.safeParse(f.get("item")); const slug = String(f.get("slug") ?? "").trim().toLowerCase(); const role = z.string().trim().min(2).max(60).safeParse(f.get("role"));
  if (!item.success || !role.success || !slug) return { error: "failed" };
  const supabase = await createClient();
  const { data: v } = await supabase.rpc("public_vendor", { p_slug: slug });
  const org = (v as { id: string } | null)?.id;
  if (!org) return { error: "noBusiness" };
  const { error } = await supabase.from("work_credits").insert({ item_id: item.data, org_id: org, role: role.data });
  if (error) return { error: error.message.includes("duplicate") ? "already" : "failed" };
  refresh(); return { ok: "creditSent" };
}

export async function answerCredit(_: NetState, f: FormData): Promise<NetState> {
  if (!(await getUser())) return { error: "signIn" };
  const item = uuid.safeParse(f.get("item")); const org = uuid.safeParse(f.get("org"));
  if (!item.success || !org.success) return { error: "failed" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("answer_work_credit", { p_item: item.data, p_org: org.data, p_accept: f.get("accept") === "true" });
  if (error) return { error: "failed" };
  refresh(); return { ok: "done" };
}
