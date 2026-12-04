"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { STORE_FONT_SLUGS } from "@/lib/fonts";

export type StoreState = { error?: string; ok?: boolean } | null;
const uuid = z.uuid();
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
const SECTIONS = ["featured", "collections", "products", "packages", "gallery", "videos", "portfolio", "reviews", "about"] as const;
const IMG = z.string().regex(/^(\/demo-assets\/[\w./-]+|[0-9a-f-]{36}\/[\w./-]{3,120})$/);
const VIDEO = /^https:\/\/(www\.)?(youtube\.com\/watch\?v=[A-Za-z0-9_-]{6,20}|youtu\.be\/[A-Za-z0-9_-]{6,20}|vimeo\.com\/[0-9]{5,12})$/;

async function slugOf(org: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("organizations").select("slug").eq("id", org).single();
  return data?.slug as string | undefined;
}
async function done(org: string) {
  const slug = await slugOf(org);
  revalidatePath(`/app/${slug}/store`, "layout");
  revalidatePath(`/v/${slug}`, "layout");
  return { ok: true } as StoreState;
}
const fail = (e: { message: string } | null): StoreState => (e ? { error: e.message.includes("YouTube") ? "video" : e.message.includes("row-level") ? "forbidden" : "saveFailed" } : null);

/** Business page: text, contact, hours, colour, section order. Logo/cover/gallery are saved by their own forms. */
export async function savePage(_: StoreState, f: FormData): Promise<StoreState> {
  if (!(await getUser())) return { error: "forbidden" };
  const org = uuid.safeParse(f.get("org"));
  const parsed = z.object({
    tagline: z.string().trim().max(140), about: z.string().trim().max(3000), phone: z.union([z.literal(""), z.string().trim().regex(/^\+?[0-9 ()-]{7,20}$/)]),
    whatsapp: z.union([z.literal(""), z.string().trim().regex(/^\+?[0-9]{9,15}$/)]), city: z.string().trim().max(60), address: z.string().trim().max(160),
    website: z.union([z.literal(""), z.url().max(200).refine((u) => u.startsWith("https://") || u.startsWith("http://"))]),
    areas: z.string().max(400), accent: z.union([z.literal(""), z.string().regex(/^#[0-9a-fA-F]{6}$/)]),
  }).safeParse(Object.fromEntries(["tagline", "about", "phone", "whatsapp", "city", "address", "website", "areas", "accent"].map((k) => [k, String(f.get(k) ?? "")])));
  if (!org.success || !parsed.success) return { error: "validation" };
  const d = parsed.data;
  const hours: Record<string, string> = {};
  for (const day of DAYS) {
    const v = String(f.get(`h_${day}`) ?? "").trim();
    if (v && !/^\d{2}:\d{2}-\d{2}:\d{2}$/.test(v)) return { error: "validation" };
    if (v) hours[day] = v;
  }
  // availability and policies (M33) are sent only by pages that have them
  const extra: Record<string, unknown> = {};
  if (f.has("availability")) {
    const av = z.enum(["open", "busy", "away"]).safeParse(f.get("availability"));
    const until = String(f.get("away_until") ?? "");
    if (!av.success || (until && !/^\d{4}-\d{2}-\d{2}$/.test(until))) return { error: "validation" };
    extra.availability = av.data; extra.away_until = av.data === "away" && until ? until : null;
    const policies: Record<string, string> = {};
    for (const k of ["cancellation", "changes", "delivery", "files", "returns"]) {
      const v = String(f.get(`pol_${k}`) ?? "").trim().slice(0, 1200);
      if (v) policies[k] = v;
    }
    extra.policies = policies;
  }
  if (f.has("font")) {
    const font = String(f.get("font") ?? "");
    if (font && !STORE_FONT_SLUGS.includes(font)) return { error: "validation" };
    extra.font = font || null;
  }
  const sections = String(f.get("sections") ?? "").split(",").filter((s): s is (typeof SECTIONS)[number] => (SECTIONS as readonly string[]).includes(s));
  const supabase = await createClient();
  const { error } = await supabase.from("vendor_pages").upsert({
    org_id: org.data, tagline: d.tagline || null, about: d.about || null, phone: d.phone || null, whatsapp: d.whatsapp.replace(/^\+/, "") || null,
    city: d.city || null, address: d.address || null, website: d.website || null, accent: d.accent || null, hours, sections: [...new Set(sections)],
    service_areas: d.areas.split(",").map((a) => a.trim()).filter(Boolean).slice(0, 20), ...extra,
  }, { onConflict: "org_id" });
  return fail(error) ?? done(org.data);
}

/** Logo, cover or the whole gallery (an ordered list of uploaded image paths). */
export async function saveImages(org: string, field: "logo_path" | "cover_path" | "gallery", value: string | string[] | null): Promise<StoreState> {
  if (!(await getUser()) || !uuid.safeParse(org).success) return { error: "forbidden" };
  if (field === "gallery") {
    if (!Array.isArray(value) || value.length > 24 || !value.every((v) => IMG.safeParse(v).success)) return { error: "validation" };
  } else if (value !== null && (typeof value !== "string" || !IMG.safeParse(value).success)) return { error: "validation" };
  const supabase = await createClient();
  const { data: before } = await supabase.from("vendor_pages").select("logo_path, cover_path, gallery").eq("org_id", org).maybeSingle();
  const { error } = await supabase.from("vendor_pages").upsert({ org_id: org, [field]: value }, { onConflict: "org_id" });
  if (error) return fail(error);
  // remove replaced uploads from storage (never demo art)
  const old = field === "gallery" ? ((before?.gallery as string[] | null) ?? []).filter((p) => !(value as string[]).includes(p)) : [before?.[field] as string | null].filter((p): p is string => !!p && p !== value);
  const own = old.filter((p) => p.startsWith(`${org}/`));
  if (own.length) await supabase.storage.from("portfolio").remove(own);
  return done(org);
}

export async function saveVideos(_: StoreState, f: FormData): Promise<StoreState> {
  if (!(await getUser())) return { error: "forbidden" };
  const org = uuid.safeParse(f.get("org"));
  if (!org.success) return { error: "validation" };
  let videos: { url: string; title: string }[] = [];
  try { videos = JSON.parse(String(f.get("videos") ?? "[]")); } catch { return { error: "validation" }; }
  const add = String(f.get("url") ?? "").trim();
  if (add) {
    if (!VIDEO.test(add)) return { error: "video" };
    videos.push({ url: add, title: String(f.get("title") ?? "").trim().slice(0, 80) });
  }
  const rm = Number(f.get("remove") ?? -1);
  if (rm >= 0) videos.splice(rm, 1);
  if (videos.length > 8 || !videos.every((v) => VIDEO.test(v.url))) return { error: videos.length > 8 ? "tooMany" : "video" };
  const supabase = await createClient();
  const { error } = await supabase.from("vendor_pages").upsert({ org_id: org.data, videos }, { onConflict: "org_id" });
  return fail(error) ?? done(org.data);
}

/** Featured toggle and display order for products. */
export async function setProductOrder(_: StoreState, f: FormData): Promise<StoreState> {
  if (!(await getUser())) return { error: "forbidden" };
  const org = uuid.safeParse(f.get("org"));
  if (!org.success) return { error: "validation" };
  const ids = String(f.get("order") ?? "").split(",").filter((x) => uuid.safeParse(x).success);
  const featured = String(f.get("featured") ?? "").split(",").filter((x) => uuid.safeParse(x).success).slice(0, 12);
  const supabase = await createClient();
  for (const [i, id] of ids.entries()) {
    const { error } = await supabase.from("offerings").update({ sort: (i + 1) * 10 }).eq("id", id).eq("org_id", org.data);
    if (error) return fail(error);
  }
  const { error } = await supabase.from("vendor_pages").upsert({ org_id: org.data, featured }, { onConflict: "org_id" });
  return fail(error) ?? done(org.data);
}

export async function addCollection(_: StoreState, f: FormData): Promise<StoreState> {
  if (!(await getUser())) return { error: "forbidden" };
  const org = uuid.safeParse(f.get("org")); const name = z.string().trim().min(2).max(60).safeParse(f.get("name"));
  if (!org.success || !name.success) return { error: "validation" };
  const supabase = await createClient();
  const { count } = await supabase.from("store_collections").select("id", { count: "exact", head: true }).eq("org_id", org.data);
  const { error } = await supabase.from("store_collections").insert({ org_id: org.data, name: name.data, sort: (count ?? 0) + 1 });
  return fail(error) ?? done(org.data);
}

export async function deleteCollection(_: StoreState, f: FormData): Promise<StoreState> {
  if (!(await getUser())) return { error: "forbidden" };
  const org = uuid.safeParse(f.get("org")); const id = uuid.safeParse(f.get("id"));
  if (!org.success || !id.success) return { error: "validation" };
  const supabase = await createClient();
  const { error, count } = await supabase.from("store_collections").delete({ count: "exact" }).eq("id", id.data).eq("org_id", org.data);
  if (!error && !count) return { error: "forbidden" };
  return fail(error) ?? done(org.data);
}

/** Which products are in a collection (checkbox list). */
export async function setCollectionItems(_: StoreState, f: FormData): Promise<StoreState> {
  if (!(await getUser())) return { error: "forbidden" };
  const org = uuid.safeParse(f.get("org")); const id = uuid.safeParse(f.get("id"));
  if (!org.success || !id.success) return { error: "validation" };
  const items = f.getAll("items").map(String).filter((x) => uuid.safeParse(x).success);
  const supabase = await createClient();
  const { error: e1 } = await supabase.from("store_collection_items").delete().eq("collection_id", id.data);
  if (e1) return fail(e1);
  if (items.length) {
    const { error } = await supabase.from("store_collection_items").insert(items.map((o, i) => ({ collection_id: id.data, offering_id: o, sort: i + 1 })));
    if (error) return fail(error);
  }
  return done(org.data);
}

export async function savePackage(_: StoreState, f: FormData): Promise<StoreState> {
  const user = await getUser();
  if (!user) return { error: "forbidden" };
  const org = uuid.safeParse(f.get("org"));
  const id = f.get("id") ? uuid.safeParse(f.get("id")) : null;
  const parsed = z.object({
    title: z.string().trim().min(2).max(80), description: z.string().trim().max(600), price: z.coerce.number().positive().max(1_000_000),
    starts_at: z.union([z.literal(""), z.iso.date()]), ends_at: z.union([z.literal(""), z.iso.date()]),
  }).safeParse(Object.fromEntries(["title", "description", "price", "starts_at", "ends_at"].map((k) => [k, String(f.get(k) ?? "")])));
  if (!org.success || !parsed.success || (id && !id.success)) return { error: "validation" };
  const items = f.getAll("item").map(String).map((o, i) => ({ offering_id: o, qty: Number(f.getAll("qty")[i]) || 0 }))
    .filter((x) => uuid.safeParse(x.offering_id).success && x.qty > 0);
  if (new Set(items.map((i) => i.offering_id)).size < 2) return { error: "pkgNeedTwo" };
  const d = parsed.data;
  const row = { org_id: org.data, title: d.title, description: d.description || null, price: Math.round(d.price * 100), items,
    starts_at: d.starts_at || null, ends_at: d.ends_at || null, active: f.getAll("active").includes("on") };
  const supabase = await createClient();
  const { error } = id ? await supabase.from("store_packages").update(row).eq("id", id.data).eq("org_id", org.data)
    : await supabase.from("store_packages").insert({ ...row, created_by: user.id });
  return fail(error) ?? done(org.data);
}

export async function deletePackage(_: StoreState, f: FormData): Promise<StoreState> {
  if (!(await getUser())) return { error: "forbidden" };
  const org = uuid.safeParse(f.get("org")); const id = uuid.safeParse(f.get("id"));
  if (!org.success || !id.success) return { error: "validation" };
  const supabase = await createClient();
  const { error } = await supabase.from("store_packages").delete().eq("id", id.data).eq("org_id", org.data);
  return fail(error) ?? done(org.data);
}

/** Customer asks for a bundle → a quote request to the business (the business answers with a real quote). */
export async function requestPackage(_: StoreState, f: FormData): Promise<StoreState & { id?: string }> {
  if (!(await getUser())) return { error: "signIn" };
  const pkg = uuid.safeParse(f.get("package")); const buyer = uuid.safeParse(f.get("buyer"));
  if (!pkg.success || !buyer.success) return { error: "validation" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("request_package", { p_package: pkg.data, p_buyer_org: buyer.data, p_note: String(f.get("note") ?? "").slice(0, 500) });
  if (error) return { error: error.message.includes("own store") ? "forbidden" : "saveFailed" };
  revalidatePath("/quotes");
  return { ok: true, id: data as string };
}

/** Counted from the public store page (a number per day — no visitor data). */
export async function trackView(org: string, offering?: string) {
  if (!uuid.safeParse(org).success || (offering && !uuid.safeParse(offering).success)) return;
  const supabase = await createClient();
  await supabase.rpc("track_store_view", { p_org: org, p_offering: offering ?? null });
}

/** A whole store bundle into the cart: fixed quantities, default options, one brief for every item. */
export async function addPackageToCart(input: { pkg: string; brief: unknown }): Promise<StoreState> {
  if (!(await getUser())) return { error: "signIn" };
  const pkg = uuid.safeParse(input.pkg);
  const brief = z.record(z.string(), z.union([z.string().max(2000), z.number(), z.array(z.string().max(200)).max(30)])).safeParse(input.brief ?? {});
  if (!pkg.success || !brief.success) return { error: "validation" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("add_package_to_cart", { p_package: pkg.data, p_brief: brief.data });
  if (error) {
    const m = error.message;
    return { error: m.includes("own store") ? "ownStore" : m.includes("brief incomplete") ? "brief" : m.includes("not available") || m.includes("no longer") || m.includes("price unavailable") ? "unavailable" : "saveFailed" };
  }
  revalidatePath("/cart");
  return { ok: true };
}
