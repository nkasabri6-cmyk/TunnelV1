"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getUser } from "@/lib/session";
import { contentMatches, type AllowedMime } from "@/lib/files/rules";
import { portfolioUrl } from "@/lib/data/portfolio";

export type PortfolioState = { error?: string; ok?: string; bad?: string[] } | null;

const IMAGE = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/;
const MIME: Record<string, AllowedMime> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

/** Reads the first bytes of each uploaded image and removes anything that isn't really a JPEG/PNG/WebP. */
async function verifyImages(paths: string[]) {
  const bad: string[] = [];
  for (const p of paths) {
    const res = await fetch(portfolioUrl(p), { headers: { Range: "bytes=0-31" }, cache: "no-store", signal: AbortSignal.timeout(15000) }).catch(() => null);
    const head = res && (res.ok || res.status === 206) ? new Uint8Array(await res.arrayBuffer()).slice(0, 32) : new Uint8Array();
    if (!contentMatches(MIME[p.split(".").pop()!], head)) bad.push(p);
  }
  return bad;
}

export async function savePortfolioItem(input: {
  orgId: string; slug: string; id?: string; title: string; description?: string; categoryId?: string; clientName?: string; year?: number | null;
  images: string[]; published: boolean; videoUrl?: string; tags?: string[];
}): Promise<PortfolioState> {
  if (!(await getUser())) return { error: "forbidden" };
  const p = z.object({
    orgId: z.uuid(), slug: z.string().min(1).max(60), id: z.uuid().optional(), title: z.string().trim().min(2).max(120),
    description: z.string().trim().max(2000).optional(), categoryId: z.uuid().optional().or(z.literal("")),
    clientName: z.string().trim().max(120).optional(), year: z.number().int().min(1990).max(2100).nullable().optional(),
    images: z.array(z.string().regex(IMAGE)).max(12), published: z.boolean(),
    videoUrl: z.union([z.literal(""), z.url().startsWith("https://").max(300)]).optional(), tags: z.array(z.string().trim().min(1).max(30)).max(12).optional(),
  }).safeParse(input);
  if (!p.success) return { error: "validation" };
  const d = p.data;
  if (d.images.some((i) => !i.startsWith(`${d.orgId}/`))) return { error: "forbidden" };
  if (d.published && d.images.length === 0) return { error: "needImage" };
  const supabase = await createClient();
  const bad = await verifyImages(d.images);
  if (bad.length) {
    await supabase.storage.from("portfolio").remove(bad);
    return { error: "badImage", bad };
  }
  const row = {
    org_id: d.orgId, title: d.title, description: d.description || null, category_id: d.categoryId || null, client_name: d.clientName || null,
    year: d.year ?? null, images: d.images, published: d.published,
    // Creative Network fields (M39) are sent only by editors that have them
    ...(d.videoUrl !== undefined ? { video_url: d.videoUrl || null } : {}),
    ...(d.tags !== undefined ? { tags: [...new Set(d.tags.map((x) => x.toLowerCase().replace(/^#/, "")))] } : {}),
  };
  const { error } = d.id
    ? await supabase.from("portfolio_items").update(row).eq("id", d.id).eq("org_id", d.orgId)
    : await supabase.from("portfolio_items").insert({ ...row, created_by: (await getUser())!.id });
  if (error) return { error: error.message.includes("row-level security") ? "forbidden" : "generic" };
  revalidatePath(`/[locale]/app/${d.slug}/portfolio`, "page");
  return { ok: d.id ? "updated" : "created" };
}

export async function setPublished(form: FormData) {
  const p = z.object({ id: z.uuid(), slug: z.string().min(1).max(60), published: z.enum(["true", "false"]) })
    .safeParse({ id: form.get("id"), slug: form.get("slug"), published: form.get("published") });
  if (!p.success || !(await getUser())) return;
  const supabase = await createClient();
  await supabase.from("portfolio_items").update({ published: p.data.published === "true" }).eq("id", p.data.id);
  revalidatePath(`/[locale]/app/${p.data.slug}/portfolio`, "page");
}

export async function deletePortfolioItem(form: FormData) {
  const p = z.object({ id: z.uuid(), slug: z.string().min(1).max(60) }).safeParse({ id: form.get("id"), slug: form.get("slug") });
  if (!p.success || !(await getUser())) return;
  const supabase = await createClient();
  const { data } = await supabase.from("portfolio_items").delete().eq("id", p.data.id).select("images").maybeSingle();
  if (data?.images?.length) await supabase.storage.from("portfolio").remove(data.images as string[]);
  revalidatePath(`/[locale]/app/${p.data.slug}/portfolio`, "page");
}

/** Removes images uploaded in the editor but not saved (e.g. the user removed them before saving). */
export async function discardImages(orgId: string, paths: string[]) {
  if (!(await getUser())) return;
  const ok = paths.filter((x) => IMAGE.test(x) && x.startsWith(`${orgId}/`));
  if (!ok.length) return;
  const supabase = await createClient();
  const { data } = await supabase.from("portfolio_items").select("images").eq("org_id", orgId);
  const used = new Set((data ?? []).flatMap((r) => r.images as string[]));
  const orphan = ok.filter((x) => !used.has(x));
  if (orphan.length) await supabase.storage.from("portfolio").remove(orphan);
}
