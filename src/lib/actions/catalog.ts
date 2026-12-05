"use server";
import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { createClient } from "@/lib/supabase/server";
import { getUser } from "@/lib/session";
import { offeringInput, type OfferingInput } from "@/lib/domain/offering-input";
import { PRESETS } from "@/lib/domain/presets";
import { dbErrorKey } from "@/lib/domain/validation";
import { copySlug, scalePrices } from "@/lib/domain/catalog-tools";
import type { OfferingConfig } from "@/lib/domain/pricing";

export type CatalogState = { error?: string; ok?: string; detail?: string } | null;


async function client() {
  if (!(await getUser())) throw new Error("auth required");
  return createClient();
}

export async function createFromPreset(form: FormData) {
  const locale = (await getLocale()) as Locale;
  const orgId = z.uuid().parse(form.get("org_id"));
  const orgSlug = z.string().parse(form.get("org_slug"));
  const preset = PRESETS.find((p) => p.key === form.get("preset"));
  if (!preset) throw new Error("unknown preset");
  const supabase = await client();
  const user = await getUser();
  const { data: cat } = await supabase.from("categories").select("id").eq("slug", preset.category).single();
  const base = preset.key.replace(/_/g, "-");
  let created: { id: string } | null = null;
  for (let i = 0; i < 20 && !created; i++) {
    const { data, error } = await supabase.from("offerings").insert({
      org_id: orgId, category_id: cat!.id, kind: preset.kind, slug: i ? `${base}-${i + 1}` : base,
      title: preset.title[locale] ?? preset.title.he, content_locale: locale, lead_time_days: preset.lead,
      translations: Object.fromEntries((["he", "ar", "en"] as const).filter((l) => l !== locale).map((l) => [l, { title: preset.title[l] }])),
      config: preset.config, created_by: user!.id,
    }).select("id").single();
    if (data) created = data;
    else if (!error?.message.includes("duplicate")) throw new Error(error?.message);
  }
  redirect({ href: `/app/${orgSlug}/catalog/${created!.id}`, locale });
}

export async function saveOffering(input: OfferingInput): Promise<CatalogState> {
  const parsed = offeringInput.safeParse(input);
  if (!parsed.success) return { error: "validation", detail: parsed.error.issues.map((i) => i.path.join(".")).slice(0, 3).join(", ") };
  const { id, ...rest } = parsed.data;
  const supabase = await client();
  const { error, count } = await supabase.from("offerings").update(rest, { count: "exact" }).eq("id", id);
  if (error) return { error: error.message.includes("duplicate") ? "slugTaken" : dbErrorKey(error.message) };
  if (!count) return { error: "forbidden" };
  revalidatePath("/", "layout");
  return { ok: "saved" };
}

export async function setOfferingStatus(id: string, status: "draft" | "published" | "archived"): Promise<CatalogState> {
  const supabase = await client();
  const { error, count } = await supabase.from("offerings").update({ status }, { count: "exact" }).eq("id", z.uuid().parse(id));
  if (error) return { error: error.message.includes("approved vendors") ? "notApproved" : dbErrorKey(error.message) };
  if (!count) return { error: "forbidden" };
  revalidatePath("/", "layout");
  return { ok: status };
}

export async function deleteOffering(form: FormData) {
  const locale = (await getLocale()) as Locale;
  const supabase = await client();
  await supabase.from("offerings").delete().eq("id", z.uuid().parse(form.get("id")));
  redirect({ href: `/app/${z.string().parse(form.get("org_slug"))}/catalog`, locale });
}

/** Copy a product or service as a new draft (same options, prices, terms and cover), then open it for editing. */
export async function duplicateOffering(form: FormData) {
  const locale = (await getLocale()) as Locale;
  const id = z.uuid().parse(form.get("id"));
  const orgSlug = z.string().parse(form.get("org_slug"));
  const supabase = await client();
  const user = await getUser();
  const { data: src } = await supabase.from("offerings").select("*").eq("id", id).single();
  if (!src) throw new Error("not found");
  const { id: _id, slug, title, status: _s, created_at: _c, updated_at: _u, published_at: _p, price_from: _f, created_by: _b, ...rest } = src as Record<string, unknown>;
  void _id; void _s; void _c; void _u; void _p; void _f; void _b;
  const copyWord = { he: "עותק", ar: "نسخة", en: "copy" }[locale];
  let created: { id: string } | null = null;
  for (let n = 1; n <= 20 && !created; n++) {
    const { data, error } = await supabase.from("offerings").insert({
      ...rest, slug: copySlug(String(slug), n), title: `${String(title).slice(0, 110)} (${copyWord})`, status: "draft", created_by: user!.id,
    }).select("id").single();
    if (data) created = data;
    else if (!error?.message.includes("duplicate")) throw new Error(error?.message);
  }
  revalidatePath("/", "layout");
  redirect({ href: `/app/${orgSlug}/catalog/${created!.id}`, locale });
}

const bulkInput = z.object({
  orgId: z.uuid(),
  ids: z.array(z.uuid()).min(1).max(200),
  op: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("status"), status: z.enum(["draft", "published", "archived"]) }),
    z.object({ kind: z.literal("lead"), days: z.number().int().min(1).max(365) }),
    z.object({ kind: z.literal("shipping"), agorot: z.number().int().min(0).max(10000000) }),
    z.object({ kind: z.literal("price"), pct: z.number().min(-90).max(300).refine((n) => n !== 0) }),
    z.object({ kind: z.literal("reorder"), days: z.number().int().min(14).max(730).nullable() }),
  ]),
});
export type BulkState = { ok?: true; done?: number; failed?: { title: string; error: string }[]; error?: string } | null;

/** One change for many products at once; reports each item that couldn't change (e.g. publishing before approval). */
export async function bulkOfferings(input: z.infer<typeof bulkInput>): Promise<BulkState> {
  const parsed = bulkInput.safeParse(input);
  if (!parsed.success) return { error: "validation" };
  const { orgId, ids, op } = parsed.data;
  const supabase = await client();
  const { data: rows } = await supabase.from("offerings").select("id,title,config").eq("org_id", orgId).in("id", ids);
  if (!rows?.length) return { error: "forbidden" };
  let done = 0; const failed: { title: string; error: string }[] = [];
  for (const r of rows) {
    const patch = op.kind === "status" ? { status: op.status } : op.kind === "lead" ? { lead_time_days: op.days }
      : op.kind === "shipping" ? { shipping_fee: op.agorot } : op.kind === "reorder" ? { reorder_days: op.days }
      : { config: scalePrices(r.config as OfferingConfig, op.pct) };
    if (op.kind === "price" && (r.config as OfferingConfig).pricing.mode === "quote") { failed.push({ title: r.title, error: "quoteOnly" }); continue; }
    const { error, count } = await supabase.from("offerings").update(patch, { count: "exact" }).eq("id", r.id);
    if (error || !count) failed.push({ title: r.title, error: error?.message.includes("approved vendors") ? "notApproved" : error ? dbErrorKey(error.message) : "forbidden" });
    else done++;
  }
  revalidatePath("/", "layout");
  return { ok: true, done, failed };
}

const importRow = z.object({ title: z.string().trim().min(1).max(120), template: z.string(), summary: z.string().max(300).optional(), lead_days: z.number().int().min(1).max(365).optional(), shipping_fee: z.number().int().min(0).max(10000000).optional() });
export type ImportState = { ok?: true; inserted?: number; failed?: { line: number; error: string }[]; error?: string } | null;

/** Products from a sheet become drafts built on the chosen template; nothing is published automatically. */
export async function importOfferings(orgId: string, rows: { line: number; row: unknown }[]): Promise<ImportState> {
  const locale = (await getLocale()) as Locale;
  if (!z.uuid().safeParse(orgId).success || !Array.isArray(rows) || rows.length === 0 || rows.length > 500) return { error: "validation" };
  const supabase = await client();
  const user = await getUser();
  const { data: cats } = await supabase.from("categories").select("id,slug");
  const catId = new Map((cats ?? []).map((c) => [c.slug as string, c.id as string]));
  const { data: existing } = await supabase.from("offerings").select("slug").eq("org_id", orgId);
  const taken = new Set((existing ?? []).map((e) => String(e.slug)));
  let inserted = 0; const failed: { line: number; error: string }[] = [];
  for (const { line, row } of rows) {
    const r = importRow.safeParse(row);
    const preset = r.success ? PRESETS.find((p) => p.key === r.data.template) : undefined;
    if (!r.success || !preset || !catId.get(preset.category)) { failed.push({ line, error: "validation" }); continue; }
    const base = preset.key.replace(/_/g, "-");
    let slug = base; for (let i = 2; taken.has(slug); i++) slug = `${base}-${i}`;
    taken.add(slug);
    const { error } = await supabase.from("offerings").insert({
      org_id: orgId, category_id: catId.get(preset.category), kind: preset.kind, slug, title: r.data.title, summary: r.data.summary ?? null,
      content_locale: locale, lead_time_days: r.data.lead_days ?? preset.lead, shipping_fee: r.data.shipping_fee ?? 0,
      config: preset.config, created_by: user!.id,
    });
    if (error) failed.push({ line, error: dbErrorKey(error.message) }); else inserted++;
  }
  revalidatePath("/", "layout");
  return { ok: true, inserted, failed };
}
