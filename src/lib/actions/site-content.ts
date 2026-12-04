"use server";
import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { BUSINESS_TYPES } from "@/lib/domain/validation";
import { getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export type SiteState = { error?: string; ok?: string } | null;
const LOCALES = ["he", "ar", "en"] as const;
const l10n = (f: FormData, key: string, max: number) =>
  Object.fromEntries(LOCALES.map((l) => [l, String(f.get(`${key}_${l}`) ?? "").trim().slice(0, max)]).filter(([, v]) => v));
const day = z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]).transform((v) => v || null);
const fail = (m: string) => m.includes("row-level") || m.includes("forbidden") ? "forbidden" : m.includes("duplicate") || m.includes("unique") ? "duplicate" : m.includes("check") ? "validation" : "failed";

export async function saveBanner(_: SiteState, f: FormData): Promise<SiteState> {
  if (!(await getUser())) return { error: "forbidden" };
  const title = l10n(f, "title", 120);
  if (!title.he) return { error: "titleHe" };
  const p = z.object({ id: z.uuid().optional(), placement: z.enum(["home_top", "home_mid", "category"]), category: z.uuid().optional(),
    href: z.union([z.literal(""), z.string().regex(/^\/[A-Za-z0-9/_\-?=&%.]*$/).max(200)]), tone: z.enum(["cassis", "blue", "cream"]),
    starts: day, ends: day, sort: z.coerce.number().int().min(0).max(999) })
    .safeParse({ id: f.get("id") || undefined, placement: f.get("placement"), category: f.get("category") || undefined, href: f.get("href") ?? "",
      tone: f.get("tone") ?? "cassis", starts: f.get("starts") ?? "", ends: f.get("ends") ?? "", sort: f.get("sort") || 0 });
  if (!p.success) return { error: p.error.issues[0]?.path[0] === "href" ? "href" : "validation" };
  const d = p.data;
  if (d.placement === "category" && !d.category) return { error: "category" };
  const row = { placement: d.placement, category_id: d.placement === "category" ? d.category! : null, title, body: l10n(f, "body", 300), cta: l10n(f, "cta", 40),
    href: d.href || null, tone: d.tone, starts_on: d.starts, ends_on: d.ends, active: f.get("active") === "on", sort: d.sort };
  const supabase = await createClient();
  const { error } = d.id ? await supabase.from("site_banners").update(row).eq("id", d.id) : await supabase.from("site_banners").insert(row);
  if (error) return { error: fail(error.message) };
  revalidatePath("/", "layout");
  return { ok: d.id ? "saved" : "created" };
}

export async function deleteBanner(_: SiteState, f: FormData): Promise<SiteState> {
  const id = z.uuid().safeParse(f.get("id"));
  if (!id.success || !(await getUser())) return { error: "failed" };
  const supabase = await createClient();
  const { error } = await supabase.from("site_banners").delete().eq("id", id.data);
  if (error) return { error: fail(error.message) };
  revalidatePath("/", "layout");
  return { ok: "deleted" };
}

export async function saveLanding(_: SiteState, f: FormData): Promise<SiteState> {
  if (!(await getUser())) return { error: "forbidden" };
  const title = l10n(f, "title", 120);
  if (!title.he) return { error: "titleHe" };
  const p = z.object({ id: z.uuid().optional(), slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(60), kind: z.enum(["solution", "business_type", "promotion"]),
    status: z.enum(["draft", "published"]), tone: z.enum(["cassis", "blue", "cream"]), starts: day, ends: day })
    .safeParse({ id: f.get("id") || undefined, slug: String(f.get("slug") ?? "").trim().toLowerCase(), kind: f.get("kind"), status: f.get("status"),
      tone: f.get("tone") ?? "cassis", starts: f.get("starts") ?? "", ends: f.get("ends") ?? "" });
  if (!p.success) return { error: p.error.issues[0]?.path[0] === "slug" ? "slug" : "validation" };
  const ids = (k: string) => f.getAll(k).map(String).filter((x) => z.uuid().safeParse(x).success).slice(0, 24);
  const types = f.getAll("types").map(String).filter((x) => (BUSINESS_TYPES as readonly string[]).includes(x) && x !== "customer").slice(0, 24);
  const text = (n: number) => { const b = l10n(f, `text${n}`, 2000); return b.he ? [{ type: "text", body: b }] : []; };
  const sections = [
    ...text(1),
    ...(ids("categories").length ? [{ type: "categories", items: ids("categories") }] : []),
    ...text(2),
    ...(types.length ? [{ type: "businesses", items: types }] : []),
    ...(ids("services").length ? [{ type: "services", items: ids("services") }] : []),
    ...(f.get("deals") === "on" ? [{ type: "deals" }] : []),
    ...text(3),
  ];
  const d = p.data;
  const row = { slug: d.slug, kind: d.kind, status: d.status, tone: d.tone, title, intro: l10n(f, "intro", 600), sections, starts_on: d.starts, ends_on: d.ends };
  const supabase = await createClient();
  const { data, error } = d.id ? await supabase.from("landing_pages").update(row).eq("id", d.id).select("id").single()
    : await supabase.from("landing_pages").insert(row).select("id").single();
  if (error) return { error: fail(error.message) };
  revalidatePath("/", "layout");
  if (!d.id) redirect({ href: `/admin/content/pages/${data.id}`, locale: (await getLocale()) as Locale });
  return { ok: "saved" };
}
