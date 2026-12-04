"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { FORMATS, NETWORK_KEYS, NETWORKS } from "@/lib/social";

export type SocialState = { error?: string; ok?: string; link?: string } | null;
const uuid = z.uuid();
const err = (m: string) => m.includes("forbidden") || m.includes("row-level") ? "forbidden" : m.includes("approve first") ? "approveFirst" : m.includes("link required") ? "link"
  : m.includes("choose networks") ? "networks" : m.includes("empty post") ? "empty" : m.includes("not published") ? "notPublished" : m.includes("belong") ? "media"
  : m.includes("invalid link") ? "invalidLink" : m.includes("already decided") ? "decided" : m.includes("comment required") ? "comment" : m.includes("name required") ? "name" : "failed";
const done = () => revalidatePath("/", "layout");

/** Create or update a post. Text per network may override the shared caption; limits are enforced per network. */
export async function savePost(_: SocialState, f: FormData): Promise<SocialState> {
  if (!(await getUser())) return { error: "forbidden" };
  const id = f.get("id") ? uuid.safeParse(f.get("id")) : null;
  const org = uuid.safeParse(f.get("org"));
  const networks = f.getAll("networks").map(String).filter((n): n is (typeof NETWORK_KEYS)[number] => (NETWORK_KEYS as string[]).includes(n));
  const p = z.object({ title: z.string().trim().min(2).max(120), body: z.string().max(5000), format: z.enum(FORMATS), campaign: z.string().trim().max(80), client: z.string(), when: z.string() })
    .safeParse({ title: f.get("title"), body: String(f.get("body") ?? ""), format: f.get("format") ?? "post", campaign: String(f.get("campaign") ?? ""), client: String(f.get("client") ?? ""), when: String(f.get("when") ?? "") });
  if (!org.success || !p.success || (id && !id.success)) return { error: "validation" };
  const variants: Record<string, string> = {};
  for (const n of networks) { const v = String(f.get(`v_${n}`) ?? "").trim(); if (v) variants[n] = v.slice(0, 5000); }
  for (const n of networks) {
    const limit = NETWORKS.find((x) => x.key === n)!.limit;
    if ((variants[n] ?? p.data.body).length > limit) return { error: "tooLong" };
  }
  const media = f.getAll("media").map(String).filter((m) => m.startsWith(`${org.data}/`)).slice(0, 10);
  const when = p.data.when ? new Date(p.data.when) : null;
  if (when && Number.isNaN(when.getTime())) return { error: "validation" };
  const row = { org_id: org.data, title: p.data.title, body: p.data.body, variants, networks, format: p.data.format, media, campaign: p.data.campaign || null,
    client_id: uuid.safeParse(p.data.client).success ? p.data.client : null, scheduled_at: when ? when.toISOString() : null };
  const supabase = await createClient();
  if (id?.success) {
    const { error } = await supabase.from("social_posts").update(row).eq("id", id.data);
    if (error) return { error: err(error.message) };
    done(); return { ok: "saved" };
  }
  const { data, error } = await supabase.from("social_posts").insert(row).select("id").single();
  if (error) return { error: err(error.message) };
  const slug = String(f.get("slug") ?? "");
  redirect(`/${String(f.get("locale") ?? "he")}/app/${slug}/social/post/${data.id}`);
}

export async function setArchived(_: SocialState, f: FormData): Promise<SocialState> {
  const id = uuid.safeParse(f.get("id")); if (!id.success || !(await getUser())) return { error: "failed" };
  const supabase = await createClient();
  const { error } = await supabase.from("social_posts").update({ status: f.get("archive") === "true" ? "archived" : "draft" }).eq("id", id.data);
  if (error) return { error: err(error.message) };
  done(); return { ok: "saved" };
}

/** Review link for the client (shown once). */
export async function requestReview(_: SocialState, f: FormData): Promise<SocialState> {
  const id = uuid.safeParse(f.get("id")); if (!id.success || !(await getUser())) return { error: "failed" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("social_request_review", { p_post: id.data });
  if (error) return { error: err(error.message) };
  done(); return { ok: "reviewSent", link: `/review/${data as string}` };
}

export async function approveInternal(_: SocialState, f: FormData): Promise<SocialState> {
  const id = uuid.safeParse(f.get("id")); if (!id.success || !(await getUser())) return { error: "failed" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("social_approve_internal", { p_post: id.data, p_note: String(f.get("note") ?? "") });
  if (error) return { error: err(error.message) };
  done(); return { ok: "approved" };
}

export async function markPublished(_: SocialState, f: FormData): Promise<SocialState> {
  const id = uuid.safeParse(f.get("id")); if (!id.success || !(await getUser())) return { error: "failed" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("social_mark_published", { p_post: id.data, p_network: String(f.get("network") ?? ""), p_url: String(f.get("url") ?? "").trim() });
  if (error) return { error: err(error.message) };
  done(); return { ok: "published" };
}

export async function addMetrics(_: SocialState, f: FormData): Promise<SocialState> {
  const id = uuid.safeParse(f.get("id")); if (!id.success || !(await getUser())) return { error: "failed" };
  const vals: Record<string, number> = {};
  for (const k of ["reach", "impressions", "likes", "comments", "shares", "saves", "clicks", "video_views"]) {
    const v = String(f.get(k) ?? "").trim(); if (!v) continue;
    const n = Number(v); if (!Number.isInteger(n) || n < 0 || n > 1e9) return { error: "validation" }; vals[k] = n;
  }
  if (!Object.keys(vals).length) return { error: "validation" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("social_add_metrics", { p_post: id.data, p_network: String(f.get("network") ?? ""), p_values: vals });
  if (error) return { error: err(error.message) };
  done(); return { ok: "metricsSaved" };
}

export async function saveAccount(_: SocialState, f: FormData): Promise<SocialState> {
  if (!(await getUser())) return { error: "forbidden" };
  const p = z.object({ org: uuid, network: z.enum(NETWORK_KEYS as [string, ...string[]]), handle: z.string().trim().min(1).max(80), url: z.union([z.literal(""), z.url().startsWith("https://").max(300)]), client: z.string() })
    .safeParse({ org: f.get("org"), network: f.get("network"), handle: f.get("handle"), url: String(f.get("url") ?? "").trim(), client: String(f.get("client") ?? "") });
  if (!p.success) return { error: "validation" };
  const supabase = await createClient();
  const { error } = await supabase.from("social_accounts").insert({ org_id: p.data.org, network: p.data.network, handle: p.data.handle.replace(/^@/, ""), profile_url: p.data.url || null,
    client_id: uuid.safeParse(p.data.client).success ? p.data.client : null });
  if (error) return { error: err(error.message) };
  done(); return { ok: "saved" };
}

export async function deleteAccount(_: SocialState, f: FormData): Promise<SocialState> {
  const id = uuid.safeParse(f.get("id")); if (!id.success || !(await getUser())) return { error: "failed" };
  const supabase = await createClient();
  const { error } = await supabase.from("social_accounts").delete().eq("id", id.data);
  if (error) return { error: err(error.message) };
  done(); return { ok: "saved" };
}

/** Public: the client approves or asks for changes from the review link (no account). */
export async function reviewDecide(_: SocialState, f: FormData): Promise<SocialState> {
  const token = String(f.get("token") ?? "");
  if (!/^rv_[a-f0-9]{64}$/.test(token)) return { error: "invalidLink" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("social_review_decide", { p_token: token, p_decision: String(f.get("decision") ?? ""), p_name: String(f.get("name") ?? ""), p_comment: String(f.get("comment") ?? "") });
  if (error) return { error: err(error.message) };
  return { ok: data === "approved" ? "thanksApproved" : "thanksChanges" };
}
