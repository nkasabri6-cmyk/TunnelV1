"use server";
import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { createClient } from "@/lib/supabase/server";
import { getUser } from "@/lib/session";

/** Messages, support tickets, reviews and portfolio. All rules are enforced again by the database RPCs/RLS. */
export type SocialState = { error?: string; ok?: string } | null;

function socialError(message: string | undefined): string {
  const m = (message ?? "").toLowerCase();
  for (const [needle, key] of [
    ["not reachable", "notReachable"], ["same workspace", "sameWorkspace"], ["not completed", "notCompleted"],
    ["duplicate", "alreadyReviewed"], ["already", "alreadyReviewed"], ["dispute needs order", "disputeNeedsOrder"],
    ["forbidden", "forbidden"], ["not found", "notFound"],
  ] as const) if (m.includes(needle)) return key;
  return "generic";
}

async function db() {
  if (!(await getUser())) throw new Error("auth required");
  return createClient();
}
const uuid = z.uuid();
const go = async (href: string) => redirect({ href, locale: (await getLocale()) as Locale });

// ------------------------------------------------------------------ messages
export async function sendMessage(_: SocialState, form: FormData): Promise<SocialState> {
  const p = z.object({ conv: uuid, org: uuid, slug: z.string().min(1).max(60), body: z.string().trim().min(1).max(4000) })
    .safeParse({ conv: form.get("conv"), org: form.get("org"), slug: form.get("slug"), body: form.get("body") });
  if (!p.success) return { error: "empty" };
  const supabase = await db();
  const { error } = await supabase.rpc("send_message", { p_conv: p.data.conv, p_org: p.data.org, p_body: p.data.body });
  if (error) return { error: socialError(error.message) };
  revalidatePath(`/[locale]/app/${p.data.slug}/messages/${p.data.conv}`, "page");
  revalidatePath(`/[locale]/messages/${p.data.conv}`, "page");
  return { ok: "sent" };
}

/** "Message this business" from a public vendor page: opens (or reuses) the direct conversation. */
export async function contactVendor(_: SocialState, form: FormData): Promise<SocialState> {
  const user = await getUser();
  if (!user) return { error: "login" };
  const p = z.object({ from: uuid, to: uuid, subject: z.string().trim().min(1).max(160), body: z.string().trim().min(1).max(4000) })
    .safeParse({ from: form.get("from"), to: form.get("to"), subject: form.get("subject"), body: form.get("body") });
  if (!p.success) return { error: "empty" };
  const supabase = await createClient();
  const { data: conv, error } = await supabase.rpc("start_conversation", { p_from_org: p.data.from, p_to_org: p.data.to, p_subject: p.data.subject });
  if (error || !conv) return { error: socialError(error?.message) };
  const { error: e2 } = await supabase.rpc("send_message", { p_conv: conv, p_org: p.data.from, p_body: p.data.body });
  if (e2) return { error: socialError(e2.message) };
  const { data: org } = await supabase.from("organizations").select("slug").eq("id", p.data.from).single();
  await go(`/app/${org!.slug}/messages/${conv}`);
  return null;
}

/** Opens the order's conversation (created on first use) and jumps to it. */
export async function openOrderChat(form: FormData) {
  const p = z.object({ order: uuid, slug: z.string().min(1).max(60) }).safeParse({ order: form.get("order"), slug: form.get("slug") });
  if (!p.success) return;
  const supabase = await db();
  const { data: conv } = await supabase.rpc("order_conversation", { p_order: p.data.order });
  if (conv) await go(`/app/${p.data.slug}/messages/${conv}`);
}

// ------------------------------------------------------------------ support
const CATEGORIES = ["account", "order", "payment", "dispute", "vendor", "bug", "other"] as const;
export async function openTicket(_: SocialState, form: FormData): Promise<SocialState> {
  const p = z.object({
    org: uuid, slug: z.string().min(1).max(60), category: z.enum(CATEGORIES), subject: z.string().trim().min(3).max(160),
    body: z.string().trim().min(1).max(8000), order: uuid.optional(),
  }).safeParse({ org: form.get("org"), slug: form.get("slug"), category: form.get("category"), subject: form.get("subject"),
    body: form.get("body"), order: form.get("order") || undefined });
  if (!p.success) return { error: "validation" };
  const supabase = await db();
  const { data: id, error } = await supabase.rpc("open_ticket", { p_org: p.data.org, p_category: p.data.category, p_subject: p.data.subject,
    p_body: p.data.body, p_order: p.data.order ?? null });
  if (error || !id) return { error: socialError(error?.message) };
  await go(`/app/${p.data.slug}/support/${id}`);
  return null;
}

export async function replyTicket(_: SocialState, form: FormData): Promise<SocialState> {
  const p = z.object({ ticket: uuid, body: z.string().trim().min(1).max(8000), internal: z.boolean(), back: z.string().startsWith("/").max(200) })
    .safeParse({ ticket: form.get("ticket"), body: form.get("body"), internal: form.get("internal") === "on", back: form.get("back") });
  if (!p.success) return { error: "empty" };
  const supabase = await db();
  const { error } = await supabase.rpc("reply_ticket", { p_ticket: p.data.ticket, p_body: p.data.body, p_internal: p.data.internal });
  if (error) return { error: socialError(error.message) };
  revalidatePath(`/[locale]${p.data.back}`, "page");
  return { ok: "sent" };
}

const STATUSES = ["open", "waiting_customer", "resolved", "closed"] as const;
export async function setTicketStatus(form: FormData) {
  const p = z.object({ ticket: uuid, status: z.enum(STATUSES), back: z.string().startsWith("/").max(200) })
    .safeParse({ ticket: form.get("ticket"), status: form.get("status"), back: form.get("back") });
  if (!p.success) return;
  const supabase = await db();
  await supabase.rpc("set_ticket_status", { p_ticket: p.data.ticket, p_status: p.data.status });
  revalidatePath(`/[locale]${p.data.back}`, "page");
}

export async function assignTicketToMe(form: FormData) {
  const p = z.object({ ticket: uuid, back: z.string().startsWith("/").max(200) }).safeParse({ ticket: form.get("ticket"), back: form.get("back") });
  const user = await getUser();
  if (!p.success || !user) return;
  const supabase = await createClient();
  await supabase.rpc("assign_ticket", { p_ticket: p.data.ticket, p_staff: user.id });
  revalidatePath(`/[locale]${p.data.back}`, "page");
}

// ------------------------------------------------------------------ reviews
export async function leaveReview(_: SocialState, form: FormData): Promise<SocialState> {
  const p = z.object({ order: uuid, rating: z.coerce.number().int().min(1).max(5), body: z.string().trim().max(2000), back: z.string().startsWith("/").max(200) })
    .safeParse({ order: form.get("order"), rating: form.get("rating"), body: form.get("body") ?? "", back: form.get("back") });
  if (!p.success) return { error: "rating" };
  const supabase = await db();
  const { error } = await supabase.rpc("leave_review", { p_order: p.data.order, p_rating: p.data.rating, p_body: p.data.body || null });
  if (error) return { error: socialError(error.message) };
  revalidatePath(`/[locale]${p.data.back}`, "page");
  return { ok: "reviewed" };
}

export async function replyReview(_: SocialState, form: FormData): Promise<SocialState> {
  const p = z.object({ review: uuid, reply: z.string().trim().min(1).max(2000), back: z.string().startsWith("/").max(200) })
    .safeParse({ review: form.get("review"), reply: form.get("reply"), back: form.get("back") });
  if (!p.success) return { error: "empty" };
  const supabase = await db();
  const { error } = await supabase.rpc("reply_review", { p_review: p.data.review, p_reply: p.data.reply });
  if (error) return { error: socialError(error.message) };
  revalidatePath(`/[locale]${p.data.back}`, "page");
  return { ok: "replied" };
}

export async function moderateReview(form: FormData) {
  const p = z.object({ review: uuid, hidden: z.enum(["true", "false"]) }).safeParse({ review: form.get("review"), hidden: form.get("hidden") });
  if (!p.success) return;
  const supabase = await db();
  await supabase.rpc("moderate_review", { p_review: p.data.review, p_hidden: p.data.hidden === "true" });
  revalidatePath("/[locale]/admin/reviews", "page");
}
