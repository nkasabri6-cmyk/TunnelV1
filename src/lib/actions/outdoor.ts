"use server";
import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { createClient } from "@/lib/supabase/server";
import { getUser } from "@/lib/session";
import { dbErrorKey } from "@/lib/domain/validation";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const ids = z.array(z.uuid()).min(1).max(5000);

// ---------------------------------------------------------------- customers
/** Which sites are free for the whole period (map filter). */
export async function freeSites(siteIds: string[], from: string, to: string): Promise<Record<string, boolean>> {
  const p = z.object({ ids, from: day, to: day }).safeParse({ ids: siteIds, from, to });
  if (!p.success) return {};
  const supabase = await createClient();
  const { data } = await supabase.rpc("outdoor_free_sites", { p_sites: p.data.ids, p_from: p.data.from, p_to: p.data.to });
  return Object.fromEntries(((data ?? []) as { site_id: string; free: boolean }[]).map((r) => [r.site_id, r.free]));
}

/** Day-by-day free slots (12 weeks by default) for the site card. */
export async function siteCalendar(siteId: string, from: string, days = 84): Promise<{ day: string; free: number; total: number }[]> {
  const p = z.object({ id: z.uuid(), from: day, days: z.number().int().min(1).max(400) }).safeParse({ id: siteId, from, days });
  if (!p.success) return [];
  const supabase = await createClient();
  const { data } = await supabase.rpc("outdoor_calendar", { p_site: p.data.id, p_from: p.data.from, p_days: p.data.days });
  return (data ?? []) as { day: string; free: number; total: number }[];
}

export type QuoteLine = { key: string; qty?: number; unit?: number; amount: number };
export type ServerQuote = { ok: boolean; error?: string; min_days?: number; days?: number; space?: number; total?: number; lines?: QuoteLine[] };
const item = z.object({ site_id: z.uuid(), starts: day, ends: day, print: z.boolean(), install: z.boolean() });

/** Server prices for the campaign review (the same function the order uses). */
export async function quoteCampaign(items: unknown): Promise<Record<string, ServerQuote>> {
  const p = z.array(item).max(100).safeParse(items);
  if (!p.success) return {};
  const supabase = await createClient();
  const out: Record<string, ServerQuote> = {};
  // volume rules count the sites from the same company in this campaign
  const { data: orgs } = await supabase.from("outdoor_public_sites").select("id, org_id").in("id", p.data.map((i) => i.site_id));
  const orgOf = new Map((orgs ?? []).map((o) => [o.id, o.org_id]));
  const vol = (id: string) => p.data.filter((x) => orgOf.get(x.site_id) === orgOf.get(id)).length;
  await Promise.all(p.data.map(async (i) => {
    const { data } = await supabase.rpc("outdoor_quote", { p_site: i.site_id, p_starts: i.starts, p_ends: i.ends, p_print: i.print, p_install: i.install, p_volume: vol(i.site_id) });
    out[i.site_id] = (data ?? { ok: false, error: "unavailable" }) as ServerQuote;
  }));
  return out;
}

export type SubmitState = { error?: string; detail?: string; id?: string } | null;

export async function submitCampaign(input: { buyerOrg: string; name: string; budget: number | null; note: string; items: unknown; mode?: "order" | "quote" }): Promise<SubmitState> {
  if (!(await getUser())) return { error: "auth" };
  const p = z.object({
    buyerOrg: z.uuid(), name: z.string().trim().min(2).max(120), budget: z.number().int().min(0).max(1e10).nullable(),
    note: z.string().trim().max(2000), items: z.array(item).min(1).max(100), mode: z.enum(["order", "quote"]).default("order"),
  }).safeParse(input);
  if (!p.success) return { error: "validation" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("submit_outdoor_campaign", {
    p_buyer_org: p.data.buyerOrg, p_name: p.data.name, p_budget: p.data.budget === null ? null : p.data.budget * 100, p_note: p.data.note, p_items: p.data.items, p_mode: p.data.mode,
  });
  if (error || !data) {
    const m = error?.message ?? "";
    const code = /unavailable/.test(m) ? "taken" : /not open/.test(m) ? "ordersClosed" : /cannot be booked/.test(m) ? "cannotBook" : dbErrorKey(m);
    return { error: code, detail: (m.match(/site (\S+)/) ?? [])[1] };
  }
  revalidatePath("/", "layout");
  return { id: String(data) };
}

// ---------------------------------------------------------------- outdoor companies
export type SiteState = { error?: string; ok?: boolean; result?: Record<string, unknown> } | null;

const money = z.coerce.number().min(0).max(10_000_000).transform((n) => Math.round(n * 100));
const optMoney = z.union([z.literal(""), money]).transform((v) => (v === "" ? null : v));
const optInt = (min: number, max: number) => z.union([z.literal(""), z.coerce.number().int().min(min).max(max)]).transform((v) => (v === "" ? null : v));
const optNum = (min: number, max: number) => z.union([z.literal(""), z.coerce.number().min(min).max(max)]).transform((v) => (v === "" ? null : v));
const optText = (max: number) => z.string().trim().max(max).transform((v) => v || null);

const SITE = z.object({
  org: z.uuid(), slug: z.string().min(1).max(60), id: z.union([z.literal(""), z.uuid()]),
  code: z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,23}$/), name: z.string().trim().min(2).max(120), type_key: z.string().regex(/^[a-z][a-z0-9_]{1,30}$/),
  city: z.string().trim().min(2).max(60), address: optText(200), lat: optNum(29, 34), lng: optNum(34, 36), facing: optText(80),
  width_cm: optInt(30, 10000), height_cm: optInt(30, 10000), slots: z.coerce.number().int().min(1).max(60), slot_seconds: optInt(5, 120), hours: optText(60),
  price_week: money.refine((v) => v >= 100), price_month: optMoney, min_days: z.coerce.number().int().min(1).max(365),
  print_fee: money, install_fee: money, monthly_cost: money, landowner: optText(120), permit_until: z.union([z.literal(""), day]).transform((v) => v || null),
  description: optText(2000), notes: optText(2000), status: z.enum(["draft", "active", "maintenance", "retired"]),
  images: z.array(z.string().regex(/^(\/outdoor\/[a-z-]+\.svg|[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp))$/)).max(12),
});

export async function saveSite(_: SiteState, form: FormData): Promise<SiteState> {
  const locale = (await getLocale()) as Locale;
  const raw = Object.fromEntries([...SITE.keyof().options].map((k) => [k, k === "images" ? form.getAll("images").map(String) : String(form.get(k) ?? "")]));
  const p = SITE.safeParse(raw);
  if (!p.success) return { error: "validation", result: { field: String(p.error.issues[0]?.path[0] ?? "") } };
  const { org, slug, id, images, ...d } = p.data;
  if (images.some((i) => !i.startsWith("/outdoor/") && !i.startsWith(`${org}/`))) return { error: "forbidden" };
  const row = { ...d, images, lit: form.get("lit") === "on", listed: form.get("listed") === "on" };
  const supabase = await createClient();
  const user = await getUser();
  const res = id
    ? await supabase.from("outdoor_sites").update(row).eq("id", id).eq("org_id", org).select("id").maybeSingle()
    : await supabase.from("outdoor_sites").insert({ ...row, org_id: org, created_by: user?.id }).select("id").maybeSingle();
  if (res.error || !res.data) return { error: res.error?.message.includes("duplicate") ? "codeTaken" : res.error ? dbErrorKey(res.error.message) : "forbidden" };
  revalidatePath(`/[locale]/app/${slug}/outdoor`, "layout");
  if (!id) redirect({ href: `/app/${slug}/outdoor/${res.data.id}?saved=1`, locale });
  return { ok: true };
}

export async function duplicateSite(form: FormData) {
  const locale = (await getLocale()) as Locale;
  const p = z.object({ id: z.uuid(), slug: z.string().min(1).max(60) }).safeParse({ id: form.get("id"), slug: form.get("slug") });
  if (!p.success) return;
  const supabase = await createClient();
  const { data: s } = await supabase.from("outdoor_sites").select("*").eq("id", p.data.id).single();
  if (!s) return;
  const { id: _id, created_at: _c, updated_at: _u, ...rest } = s;
  void _id; void _c; void _u;
  let code = `${String(rest.code).slice(0, 19)}-COPY`;
  for (let i = 2; i < 30; i++) {
    const { data: hit } = await supabase.from("outdoor_sites").select("id").eq("org_id", rest.org_id).eq("code", code).maybeSingle();
    if (!hit) break;
    code = `${String(rest.code).slice(0, 18)}-C${i}`;
  }
  const { data } = await supabase.from("outdoor_sites").insert({ ...rest, code, status: "draft", created_by: (await getUser())?.id }).select("id").single();
  if (data) redirect({ href: `/app/${p.data.slug}/outdoor/${data.id}?copied=1`, locale });
}

export async function addBookings(_: SiteState, form: FormData): Promise<SiteState> {
  const p = z.object({
    sites: ids, starts: day, ends: day, kind: z.enum(["manual", "hold", "block", "maintenance"]), client: z.string().trim().max(120), note: z.string().trim().max(500),
  }).safeParse({ sites: form.getAll("sites").map(String), starts: form.get("starts"), ends: form.get("ends"), kind: form.get("kind"), client: form.get("client") ?? "", note: form.get("note") ?? "" });
  if (!p.success) return { error: "validation" };
  if (p.data.ends < p.data.starts) return { error: "dates" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("outdoor_add_booking", { p_sites: p.data.sites, p_starts: p.data.starts, p_ends: p.data.ends, p_kind: p.data.kind, p_client: p.data.client, p_note: p.data.note });
  if (error) return { error: dbErrorKey(error.message) };
  revalidatePath("/", "layout");
  return { ok: true, result: data as Record<string, unknown> };
}

export async function cancelBooking(form: FormData) {
  const p = z.uuid().safeParse(form.get("id"));
  if (!p.success) return;
  const supabase = await createClient();
  await supabase.rpc("outdoor_cancel_booking", { p_booking: p.data });
  revalidatePath("/", "layout");
}

export async function bulkUpdate(_: SiteState, form: FormData): Promise<SiteState> {
  const p = z.object({
    sites: ids, action: z.enum(["percent", "set_week", "list", "unlist", "activate", "draft", "maintenance"]), value: z.string().max(20),
  }).safeParse({ sites: form.getAll("sites").map(String), action: form.get("action"), value: form.get("value") ?? "" });
  if (!p.success) return { error: "chooseSites" };
  const v = Number(p.data.value);
  if ((p.data.action === "percent" && (!Number.isFinite(v) || v < -90 || v > 300 || v === 0)) || (p.data.action === "set_week" && (!Number.isFinite(v) || v < 1))) return { error: "validation" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("outdoor_bulk_update", {
    p_sites: p.data.sites,
    p_percent: p.data.action === "percent" ? v : null,
    p_set_week: p.data.action === "set_week" ? Math.round(v * 100) : null,
    p_listed: p.data.action === "list" ? true : p.data.action === "unlist" ? false : null,
    p_status: p.data.action === "activate" ? "active" : p.data.action === "draft" ? "draft" : p.data.action === "maintenance" ? "maintenance" : null,
  });
  if (error) return { error: dbErrorKey(error.message) };
  revalidatePath("/", "layout");
  return { ok: true, result: { n: data } };
}

export async function importSites(org: string, rows: unknown): Promise<SiteState> {
  const p = z.object({ org: z.uuid(), rows: z.array(z.record(z.string(), z.union([z.string(), z.number(), z.boolean()]))).min(1).max(5000) }).safeParse({ org, rows });
  if (!p.success) return { error: "validation" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("outdoor_import", { p_org: p.data.org, p_rows: p.data.rows });
  if (error) return { error: dbErrorKey(error.message) };
  revalidatePath("/", "layout");
  return { ok: true, result: data as Record<string, unknown> };
}

export async function reportIssue(_: SiteState, form: FormData): Promise<SiteState> {
  const p = z.object({ org: z.uuid(), site: z.uuid(), kind: z.enum(["damage", "lighting", "screen", "cleaning", "permit", "other"]), title: z.string().trim().min(2).max(140), note: optText(2000), assignee: z.union([z.literal(""), z.uuid()]) })
    .safeParse({ org: form.get("org"), site: form.get("site"), kind: form.get("kind"), title: form.get("title"), note: String(form.get("note") ?? ""), assignee: form.get("assignee") ?? "" });
  if (!p.success) return { error: "validation" };
  const user = await getUser();
  const supabase = await createClient();
  const { error } = await supabase.from("outdoor_issues").insert({ org_id: p.data.org, site_id: p.data.site, kind: p.data.kind, title: p.data.title, note: p.data.note, assignee_id: p.data.assignee || null, created_by: user?.id });
  if (error) return { error: dbErrorKey(error.message) };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function setIssueStatus(form: FormData) {
  const p = z.object({ id: z.uuid(), status: z.enum(["open", "in_progress", "resolved"]) }).safeParse({ id: form.get("id"), status: form.get("status") });
  if (!p.success) return;
  const supabase = await createClient();
  await supabase.from("outdoor_issues").update({ status: p.data.status, resolved_at: p.data.status === "resolved" ? new Date().toISOString() : null }).eq("id", p.data.id);
  revalidatePath("/", "layout");
}

// ---------------------------------------------------------------- pricing rules
export async function saveRule(_: SiteState, form: FormData): Promise<SiteState> {
  const p = z.object({
    org: z.uuid(), name: z.string().trim().min(2).max(80), kind: z.enum(["season", "holiday", "duration", "volume"]),
    percent: z.coerce.number().min(-90).max(300).refine((v) => v !== 0), starts: z.union([z.literal(""), day]), ends: z.union([z.literal(""), day]),
    min_days: z.union([z.literal(""), z.coerce.number().int().min(2).max(1100)]), min_sites: z.union([z.literal(""), z.coerce.number().int().min(2).max(500)]),
    city: z.string().trim().max(60), type_key: z.string().max(31),
  }).safeParse(Object.fromEntries(["org", "name", "kind", "percent", "starts", "ends", "min_days", "min_sites", "city", "type_key"].map((k) => [k, String(form.get(k) ?? "")])));
  if (!p.success) return { error: "validation" };
  const d = p.data;
  const dated = d.kind === "season" || d.kind === "holiday";
  if (dated && (!d.starts || !d.ends || d.ends < d.starts)) return { error: "dates" };
  if (d.kind === "duration" && d.min_days === "") return { error: "validation" };
  if (d.kind === "volume" && d.min_sites === "") return { error: "validation" };
  const supabase = await createClient();
  const { error } = await supabase.from("outdoor_price_rules").insert({
    org_id: d.org, name: d.name, kind: d.kind, percent: d.percent, starts: dated ? d.starts : null, ends: dated ? d.ends : null,
    min_days: d.kind === "duration" ? d.min_days : null, min_sites: d.kind === "volume" ? d.min_sites : null, city: d.city || null, type_key: d.type_key || null,
  });
  if (error) return { error: dbErrorKey(error.message) };
  revalidatePath("/", "layout");
  return { ok: true };
}
export async function toggleRule(form: FormData) {
  const p = z.object({ id: z.uuid(), active: z.enum(["true", "false"]), del: z.string().optional() }).safeParse({ id: form.get("id"), active: form.get("active"), del: form.get("del") ?? undefined });
  if (!p.success) return;
  const supabase = await createClient();
  if (p.data.del) await supabase.from("outdoor_price_rules").delete().eq("id", p.data.id);
  else await supabase.from("outdoor_price_rules").update({ active: p.data.active === "true" }).eq("id", p.data.id);
  revalidatePath("/", "layout");
}

// ---------------------------------------------------------------- proposals
const propItem = z.object({ site_id: z.uuid(), starts: day, ends: day, print: z.boolean(), install: z.boolean(), price: z.number().int().min(0), alternative: z.boolean(), replaces: z.string().optional(), note: z.string().max(300).optional() });
export async function sendProposal(input: { proposal: string; items: unknown; validUntil: string; note: string }): Promise<SiteState> {
  const p = z.object({ proposal: z.uuid(), items: z.array(propItem).min(1).max(100), validUntil: day, note: z.string().trim().max(2000) }).safeParse(input);
  if (!p.success) return { error: "validation" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("outdoor_send_proposal", { p_proposal: p.data.proposal, p_items: p.data.items, p_valid_until: p.data.validUntil, p_note: p.data.note });
  if (error) {
    const m = error.message;
    return { error: /unavailable|cannot be offered/.test(m) ? "taken" : /invalid price/.test(m) ? "badPrice" : /validity/.test(m) ? "badValidity" : dbErrorKey(m), result: { detail: (m.match(/site (\S+)/) ?? [])[1] ?? "" } };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}
export async function declineProposal(form: FormData) {
  const p = z.object({ id: z.uuid(), note: z.string().trim().max(2000) }).safeParse({ id: form.get("id"), note: form.get("note") ?? "" });
  if (!p.success) return;
  const supabase = await createClient();
  await supabase.rpc("outdoor_decline_proposal", { p_proposal: p.data.id, p_note: p.data.note });
  revalidatePath("/", "layout");
}
export async function acceptProposal(proposal: string, items: string[]): Promise<SubmitState> {
  const p = z.object({ proposal: z.uuid(), items: z.array(z.uuid()).min(1).max(100) }).safeParse({ proposal, items });
  if (!p.success) return { error: "chooseItems" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("outdoor_accept_proposal", { p_proposal: p.data.proposal, p_items: p.data.items });
  if (error || !data) {
    const m = error?.message ?? "";
    return { error: /unavailable/.test(m) ? "taken" : /expired/.test(m) ? "expired" : /duplicate site/.test(m) ? "duplicateSite" : /not open/.test(m) ? "closed" : dbErrorKey(m) };
  }
  revalidatePath("/", "layout");
  return { id: String(data) };
}

// ---------------------------------------------------------------- installation photos
export async function reviewPhoto(form: FormData) {
  const p = z.object({ file: z.uuid(), approve: z.enum(["true", "false"]), site: z.union([z.literal(""), z.uuid()]), kind: z.enum(["installed", "live", "removed", "issue"]), note: z.string().trim().max(300) })
    .safeParse({ file: form.get("file"), approve: form.get("approve"), site: form.get("site") ?? "", kind: form.get("kind") ?? "installed", note: form.get("note") ?? "" });
  if (!p.success) return;
  const supabase = await createClient();
  await supabase.rpc("outdoor_review_photo", { p_file: p.data.file, p_approve: p.data.approve === "true", p_site: p.data.site || null, p_kind: p.data.kind, p_note: p.data.note || (p.data.approve === "true" ? null : "—") });
  revalidatePath("/", "layout");
}

// ---------------------------------------------------------------- landowners, contracts, permits, rent
const optPhone = z.union([z.literal(""), z.string().trim().regex(/^\+?[0-9 ()-]{9,20}$/)]).transform((v) => v || null);
export async function saveLandowner(_: SiteState, form: FormData): Promise<SiteState> {
  const p = z.object({ org: z.uuid(), name: z.string().trim().min(2).max(120), kind: z.enum(["private", "company", "municipality", "public_body"]), contact_name: optText(120), phone: optPhone,
    email: z.union([z.literal(""), z.email()]).transform((v) => v || null), tax_id: z.union([z.literal(""), z.string().regex(/^[0-9]{8,9}$/)]).transform((v) => v || null), payment_note: optText(300), notes: optText(2000) })
    .safeParse(Object.fromEntries(["org", "name", "kind", "contact_name", "phone", "email", "tax_id", "payment_note", "notes"].map((k) => [k, String(form.get(k) ?? "")])));
  if (!p.success) return { error: "validation", result: { field: String(p.error.issues[0]?.path[0] ?? "") } };
  const { org, ...d } = p.data;
  const supabase = await createClient();
  const { error } = await supabase.from("outdoor_landowners").insert({ org_id: org, ...d });
  if (error) return { error: dbErrorKey(error.message) };
  revalidatePath("/", "layout");
  return { ok: true };
}
export async function saveContract(_: SiteState, form: FormData): Promise<SiteState> {
  const p = z.object({ org: z.uuid(), landowner: z.uuid(), site: z.uuid(), number: optText(40), starts: day, ends: day, rent: money, period: z.enum(["monthly", "quarterly", "yearly"]),
    share: z.coerce.number().min(0).max(100), notice: z.coerce.number().int().min(0).max(365), terms: optText(4000) })
    .safeParse(Object.fromEntries(["org", "landowner", "site", "number", "starts", "ends", "rent", "period", "share", "notice", "terms"].map((k) => [k, String(form.get(k) ?? "")])));
  if (!p.success) return { error: "validation", result: { field: String(p.error.issues[0]?.path[0] ?? "") } };
  if (p.data.ends <= p.data.starts) return { error: "dates" };
  const d = p.data;
  const supabase = await createClient();
  const { data, error } = await supabase.from("outdoor_contracts").insert({ org_id: d.org, landowner_id: d.landowner, site_id: d.site, number: d.number, starts: d.starts, ends: d.ends,
    rent: d.rent, period: d.period, share_bps: Math.round(d.share * 100), notice_days: d.notice, auto_renew: form.get("auto_renew") === "on", terms: d.terms }).select("id").single();
  if (error || !data) return { error: dbErrorKey(error?.message) };
  await supabase.rpc("outdoor_rent_schedule", { p_contract: data.id });
  revalidatePath("/", "layout");
  return { ok: true };
}
export async function savePermit(_: SiteState, form: FormData): Promise<SiteState> {
  const p = z.object({ org: z.uuid(), site: z.uuid(), authority: z.string().trim().min(2).max(120), number: optText(60), issued: z.union([z.literal(""), day]).transform((v) => v || null),
    expires: day, fee: money, status: z.enum(["pending", "valid", "renewal", "expired", "rejected"]), notes: optText(1000) })
    .safeParse(Object.fromEntries(["org", "site", "authority", "number", "issued", "expires", "fee", "status", "notes"].map((k) => [k, String(form.get(k) ?? "")])));
  if (!p.success) return { error: "validation", result: { field: String(p.error.issues[0]?.path[0] ?? "") } };
  const { org, site, ...d } = p.data;
  const supabase = await createClient();
  const { error } = await supabase.from("outdoor_permits").insert({ org_id: org, site_id: site, ...d });
  if (error) return { error: dbErrorKey(error.message) };
  revalidatePath("/", "layout");
  return { ok: true };
}
/** Records that rent was paid (outside TUNNEL). No money moves here. */
export async function markRent(form: FormData) {
  const p = z.object({ id: z.uuid(), status: z.enum(["paid", "due", "cancelled"]), reference: z.string().trim().max(80) }).safeParse({ id: form.get("id"), status: form.get("status"), reference: form.get("reference") ?? "" });
  if (!p.success) return;
  const supabase = await createClient();
  await supabase.from("outdoor_rent_payments").update({ status: p.data.status, paid_at: p.data.status === "paid" ? new Date().toISOString().slice(0, 10) : null, reference: p.data.reference || null }).eq("id", p.data.id);
  revalidatePath("/", "layout");
}

// ---------------------------------------------------------------- digital screens
export async function saveScreenIntegration(_: SiteState, form: FormData): Promise<SiteState> {
  const p = z.object({ org: z.uuid(), provider: z.enum(["broadsign", "scala", "xibo", "yodeck", "custom_api"]), label: optText(80),
    endpoint: z.union([z.literal(""), z.url().max(300).refine((u) => u.startsWith("https://"))]).transform((v) => v || null) })
    .safeParse(Object.fromEntries(["org", "provider", "label", "endpoint"].map((k) => [k, String(form.get(k) ?? "")])));
  if (!p.success) return { error: "validation" };
  const supabase = await createClient();
  const { error } = await supabase.from("outdoor_screen_integrations").upsert({ org_id: p.data.org, provider: p.data.provider, label: p.data.label, endpoint: p.data.endpoint, status: "not_connected" }, { onConflict: "org_id,provider" });
  if (error) return { error: dbErrorKey(error.message) };
  revalidatePath("/", "layout");
  return { ok: true };
}
/**
 * Connection test. No screen-system adapter is installed yet, so the honest result is "failed" with the reason;
 * the status can never become "connected" from here (the database refuses it as well).
 */
export async function testScreenIntegration(form: FormData) {
  const p = z.uuid().safeParse(form.get("id"));
  if (!p.success) return;
  const supabase = await createClient();
  await supabase.from("outdoor_screen_integrations").update({ status: "failed", last_test_at: new Date().toISOString(), last_error: "no_adapter" }).eq("id", p.data);
  revalidatePath("/", "layout");
}
export async function addPlayReport(_: SiteState, form: FormData): Promise<SiteState> {
  const p = z.object({ org: z.uuid(), site: z.uuid(), order: z.union([z.literal(""), z.uuid()]), day, plays: z.coerce.number().int().min(0).max(100000) })
    .safeParse({ org: form.get("org"), site: form.get("site"), order: form.get("order") ?? "", day: form.get("day"), plays: form.get("plays") });
  if (!p.success) return { error: "validation" };
  const supabase = await createClient();
  const user = await getUser();
  const { error } = await supabase.from("outdoor_play_reports").upsert({ org_id: p.data.org, site_id: p.data.site, order_id: p.data.order || null, day: p.data.day, plays: p.data.plays, source: "manual", verified: false, created_by: user?.id },
    { onConflict: "site_id,order_id,day,source" });
  if (error) return { error: dbErrorKey(error.message) };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Automatic reminders for this outdoor company (M49): on/off and how many days ahead. */
export async function saveOutdoorReminders(_: SiteState, form: FormData): Promise<SiteState> {
  const n = (k: string) => Number(form.get(k));
  const p = z.object({ org: z.uuid(), artwork: z.number().int().min(1).max(30), starts: z.number().int().min(1).max(30), ends: z.number().int().min(1).max(60) })
    .safeParse({ org: String(form.get("org") ?? ""), artwork: n("artwork"), starts: n("starts"), ends: n("ends") });
  if (!p.success) return { error: "validation", result: { field: String(p.error.issues[0]?.path[0] ?? "") } };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_outdoor_reminders", { p_org: p.data.org, p_enabled: form.get("enabled") === "on",
    p_artwork: p.data.artwork, p_starts: p.data.starts, p_ends: p.data.ends, p_late: form.get("late") === "on" });
  if (error) return { error: dbErrorKey(error.message) };
  revalidatePath("/", "layout");
  return { ok: true };
}
