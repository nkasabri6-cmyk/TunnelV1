"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { verifyImages } from "@/lib/media-verify";

export type BrandState = { error?: string; ok?: string } | null;
const HEX = /^#[0-9A-Fa-f]{6}$/;
const list = (v: FormDataEntryValue | null, max: number) => String(v ?? "").split(",").map((x) => x.trim()).filter(Boolean).slice(0, max);

/** Create or update a brand of the workspace (its own brand; client brands keep their contact). */
export async function saveBrand(_: BrandState, f: FormData): Promise<BrandState> {
  if (!(await getUser())) return { error: "failed" };
  const colors = list(f.get("colors"), 8);
  if (colors.some((c) => !HEX.test(c))) return { error: "color" };
  const p = z.object({ org: z.uuid(), id: z.uuid().optional(), name: z.string().trim().min(1).max(120), voice: z.string().trim().max(1000).optional(),
    guidelines: z.string().trim().max(4000).optional(), fonts: z.array(z.string().min(1).max(60)).max(6) })
    .safeParse({ org: f.get("org"), id: f.get("id") || undefined, name: f.get("name"), voice: f.get("voice") || undefined,
      guidelines: f.get("guidelines") || undefined, fonts: list(f.get("fonts"), 6) });
  if (!p.success) return { error: "validation" };
  const d = p.data;
  const row = { name: d.name, colors: colors.map((c) => c.toUpperCase()), fonts: d.fonts, voice: d.voice ?? null, guidelines: d.guidelines ?? null };
  const supabase = await createClient();
  const { error } = d.id
    ? await supabase.from("client_brands").update(row).eq("id", d.id).eq("org_id", d.org)
    : await supabase.from("client_brands").insert({ ...row, org_id: d.org });
  if (error) return { error: error.code === "23505" ? "duplicate" : error.message.includes("row-level") ? "forbidden" : "failed" };
  revalidatePath("/[locale]/app/[org]/brand", "page");
  return { ok: d.id ? "saved" : "created" };
}

/** Share chosen brand files with the business on an order (or stop sharing them). */
export async function shareBrandFiles(_: BrandState, f: FormData): Promise<BrandState> {
  if (!(await getUser())) return { error: "failed" };
  const order = z.uuid().safeParse(f.get("order"));
  const files = z.array(z.uuid()).min(1).max(50).safeParse(f.getAll("file").map(String));
  if (!order.success) return { error: "failed" };
  if (!files.success) return { error: "pick" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("share_brand_files", { p_order: order.data, p_files: files.data, p_share: f.get("share") !== "false" });
  if (error) return { error: "failed" };
  revalidatePath("/[locale]/orders/[id]", "page");
  return { ok: f.get("share") === "false" ? "unshared" : "shared" };
}

/** Photos of the result on the reviewer's own review (uploaded to the public bucket, checked here). */
export async function setReviewPhotos(review: string, photos: string[]): Promise<BrandState> {
  if (!(await getUser())) return { error: "failed" };
  const p = z.object({ review: z.uuid(), photos: z.array(z.string().regex(/^[0-9a-f-]{36}\/reviews\/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$/)).max(4) }).safeParse({ review, photos });
  if (!p.success) return { error: "validation" };
  const supabase = await createClient();
  if (p.data.photos.length) {
    const bad = await verifyImages(p.data.photos);
    if (bad.length) { await supabase.storage.from("portfolio").remove(bad); return { error: "badImage" }; }
  }
  const { error } = await supabase.rpc("set_review_photos", { p_review: p.data.review, p_photos: p.data.photos });
  if (error) return { error: error.message.includes("too late") ? "tooLate" : "failed" };
  revalidatePath("/", "layout");
  return { ok: "photosSaved" };
}
