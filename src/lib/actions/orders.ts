"use server";
import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { createClient } from "@/lib/supabase/server";
import { getUser } from "@/lib/session";

export type OrderState = { error?: string; ok?: string; detail?: string } | null;

/** Maps order/quote database errors to translation keys in the "orders" namespace. */
function orderError(message: string | undefined): string {
  const m = (message ?? "").toLowerCase();
  for (const [needle, key] of [
    ["not open", "notOpen"], ["out of stock", "outOfStock"], ["brief incomplete", "briefIncomplete"], ["price unavailable", "priceChanged"],
    ["address required", "addressRequired"], ["own workspace", "ownWorkspace"], ["fulfillment not offered", "fulfillmentNotOffered"],
    ["no longer available", "unavailable"], ["vendor unavailable", "unavailable"], ["quote expired", "expired"],
    ["note is required", "noteRequired"], ["proof not approved", "proofNotApproved"], ["transition not allowed", "notAllowed"], ["cannot quote", "cannotQuote"],
    ["date in the past", "pastDate"], ["date unavailable", "dateTaken"], ["choose a date", "chooseDate"], ["cart is empty", "emptyCart"], ["forbidden", "forbidden"],
  ] as const) if (m.includes(needle)) return key;
  return "generic";
}

async function db() {
  if (!(await getUser())) throw new Error("auth required");
  return createClient();
}

const selection = z.object({
  quantity: z.number().int().positive().optional(), width: z.number().positive().optional(), height: z.number().positive().optional(), depth: z.number().positive().optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  options: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
});
const brief = z.record(z.string(), z.union([z.string().max(4000), z.number(), z.array(z.string().max(80)).max(20)]));

export async function addToCart(input: { offeringId: string; selection: unknown; brief: unknown }): Promise<OrderState> {
  const user = await getUser();
  if (!user) return { error: "login" };
  const p = z.object({ offeringId: z.uuid(), selection, brief }).safeParse(input);
  if (!p.success) return { error: "generic" };
  const supabase = await createClient();
  const priced = await supabase.rpc("price_offering", { p_offering: p.data.offeringId, p_sel: p.data.selection });
  if (!priced.data?.ok) return { error: "priceChanged" };
  const { data: avail } = await supabase.rpc("offering_available", { p_offering: p.data.offeringId, p_selection: p.data.selection });
  if (typeof avail === "number" && avail < Number((p.data.selection as { quantity?: number }).quantity ?? 1)) return { error: "outOfStock" };
  const { count } = await supabase.from("cart_items").select("*", { count: "exact", head: true }).eq("user_id", user.id);
  if ((count ?? 0) >= 50) return { error: "cartFull" };
  const { error } = await supabase.from("cart_items").insert({ user_id: user.id, offering_id: p.data.offeringId, selection: p.data.selection, brief: p.data.brief });
  if (error) return { error: "generic" };
  revalidatePath("/", "layout");
  return { ok: "added" };
}

export async function removeCartItem(form: FormData) {
  const supabase = await db();
  await supabase.from("cart_items").delete().eq("id", z.uuid().parse(form.get("id")));
  revalidatePath("/", "layout");
}

export async function placeOrder(_: OrderState, form: FormData): Promise<OrderState> {
  const locale = (await getLocale()) as Locale;
  const p = z.object({
    org_id: z.uuid(), org_slug: z.string(), fulfillment: z.enum(["pickup", "shipping", "digital"]),
    items: z.array(z.uuid()).min(1), city: z.string().trim().max(80), street: z.string().trim().max(120), zip: z.string().trim().max(10),
    phone: z.string().trim().max(20), note: z.string().trim().max(2000),
  }).safeParse({
    org_id: form.get("org_id"), org_slug: form.get("org_slug"), fulfillment: form.get("fulfillment"), items: form.getAll("items"),
    city: form.get("city") ?? "", street: form.get("street") ?? "", zip: form.get("zip") ?? "", phone: form.get("phone") ?? "", note: form.get("note") ?? "",
  });
  if (!p.success) return { error: "generic" };
  const supabase = await db();
  const { data, error } = await supabase.rpc("place_order", {
    p_buyer_org: p.data.org_id, p_cart_item_ids: p.data.items, p_fulfillment: p.data.fulfillment,
    p_address: p.data.fulfillment === "shipping" ? { city: p.data.city, street: p.data.street, zip: p.data.zip, phone: p.data.phone } : null,
    p_note: p.data.note,
  });
  // raw database details (e.g. a missing brief field's key) are never shown to the customer
  if (error) { const k = orderError(error.message); return { error: k, detail: k === "briefIncomplete" || !error.message.includes(":") ? undefined : error.message.split(":").slice(1).join(":").trim().slice(0, 140) }; }
  const ids = data as string[];
  revalidatePath("/", "layout");
  redirect({ href: ids.length === 1 ? `/orders/${ids[0]}` : `/orders`, locale });
  return null;
}

export async function transitionOrder(_: OrderState, form: FormData): Promise<OrderState> {
  const p = z.object({ id: z.uuid(), to: z.string(), note: z.string().trim().max(2000) })
    .safeParse({ id: form.get("id"), to: form.get("to"), note: form.get("note") ?? "" });
  if (!p.success) return { error: "generic" };
  const supabase = await db();
  const { error } = await supabase.rpc("transition_order", { p_order: p.data.id, p_to: p.data.to, p_note: p.data.note || null });
  if (error) return { error: orderError(error.message) };
  revalidatePath("/", "layout");
  return { ok: "updated" };
}

export async function addOrderNote(_: OrderState, form: FormData): Promise<OrderState> {
  const p = z.object({ id: z.uuid(), note: z.string().trim().min(1).max(2000) }).safeParse({ id: form.get("id"), note: form.get("note") });
  if (!p.success) return { error: "generic" };
  const supabase = await db();
  const { error } = await supabase.rpc("add_order_note", { p_order: p.data.id, p_note: p.data.note });
  if (error) return { error: orderError(error.message) };
  revalidatePath("/", "layout");
  return { ok: "noted" };
}

export async function createQuoteRequest(input: {
  orgId: string; orgSlug: string; categoryId: string; offeringId?: string | null; vendorId?: string | null; title: string;
  brief: unknown; budgetMin?: number | null; budgetMax?: number | null; neededBy?: string | null; customer?: boolean;
}): Promise<OrderState> {
  const locale = (await getLocale()) as Locale;
  const p = z.object({
    orgId: z.uuid(), orgSlug: z.string(), categoryId: z.uuid(), offeringId: z.uuid().nullish(), vendorId: z.uuid().nullish(),
    title: z.string().trim().min(3).max(140), brief, budgetMin: z.number().int().min(0).nullish(), budgetMax: z.number().int().min(0).nullish(),
    neededBy: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  }).safeParse(input);
  if (!p.success) return { error: "generic" };
  const supabase = await db();
  const { data, error } = await supabase.rpc("create_quote_request", {
    p_buyer_org: p.data.orgId, p_category: p.data.categoryId, p_offering: p.data.offeringId ?? null, p_vendor: p.data.vendorId ?? null,
    p_title: p.data.title, p_brief: p.data.brief, p_budget_min: p.data.budgetMin ?? null, p_budget_max: p.data.budgetMax ?? null,
    p_needed_by: p.data.neededBy ?? null,
  });
  if (error) return { error: orderError(error.message) };
  redirect({ href: input.customer ? `/quotes/${data}` : `/app/${p.data.orgSlug}/requests/${data}`, locale });
  return null;
}

export async function submitQuote(_: OrderState, form: FormData): Promise<OrderState> {
  const p = z.object({
    request_id: z.uuid(), org_id: z.uuid(), price: z.coerce.number().positive().max(100000000), lead: z.coerce.number().int().min(1).max(365),
    deliverables: z.string().trim().min(3).max(4000), revisions: z.union([z.literal(""), z.coerce.number().int().min(0).max(50)]),
    source_files: z.boolean(), usage: z.string().trim().max(1000), valid_until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }).safeParse({
    request_id: form.get("request_id"), org_id: form.get("org_id"), price: form.get("price"), lead: form.get("lead"),
    deliverables: form.get("deliverables"), revisions: form.get("revisions") ?? "", source_files: form.get("source_files") === "on",
    usage: form.get("usage") ?? "", valid_until: form.get("valid_until"),
  });
  if (!p.success) return { error: "generic" };
  const supabase = await db();
  const { error } = await supabase.rpc("submit_quote", {
    p_request: p.data.request_id, p_vendor: p.data.org_id, p_price: Math.round(p.data.price * 100), p_lead: p.data.lead,
    p_deliverables: p.data.deliverables, p_revisions: p.data.revisions === "" ? null : p.data.revisions, p_source_files: p.data.source_files,
    p_usage: p.data.usage, p_valid_until: p.data.valid_until,
  });
  if (error) return { error: orderError(error.message) };
  revalidatePath("/", "layout");
  return { ok: "quoted" };
}

export async function acceptQuote(_: OrderState, form: FormData): Promise<OrderState> {
  const locale = (await getLocale()) as Locale;
  const p = z.object({ quote_id: z.uuid(), org_slug: z.string(), fulfillment: z.enum(["pickup", "shipping", "digital"]) })
    .safeParse({ quote_id: form.get("quote_id"), org_slug: form.get("org_slug"), fulfillment: form.get("fulfillment") });
  if (!p.success) return { error: "generic" };
  const supabase = await db();
  const { data, error } = await supabase.rpc("accept_quote", { p_quote: p.data.quote_id, p_fulfillment: p.data.fulfillment, p_address: null, p_note: null });
  if (error) return { error: orderError(error.message) };
  redirect({ href: form.get("customer") === "1" ? `/orders/${data}` : `/app/${p.data.org_slug}/orders/${data}`, locale });
  return null;
}

export async function closeRequest(form: FormData) {
  const supabase = await db();
  await supabase.rpc("close_quote_request", { p_request: z.uuid().parse(form.get("id")) });
  revalidatePath("/", "layout");
}

export async function withdrawQuote(form: FormData) {
  const supabase = await db();
  await supabase.rpc("withdraw_quote", { p_quote: z.uuid().parse(form.get("id")) });
  revalidatePath("/", "layout");
}
