"use server";
import { revalidatePath } from "next/cache";
import { preflight, specFor, type Spec } from "@/lib/files/preflight";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getUser } from "@/lib/session";
import { contentMatches, MAX_FILE_BYTES, resolveMime, storageKey, type AllowedMime } from "@/lib/files/rules";

export type FileTarget = { orgId: string; entityType: "order" | "project" | "ticket" | "conversation" | "vendor_application" | "brand" | "team_channel" | "offering" | "draft"; entityId: string };
export type Purpose = "general" | "print_file" | "reference" | "deliverable" | "proof" | "evidence" | "document";
type Fail = { error: "forbidden" | "type" | "size" | "content" | "missing" | "generic" };

const target = z.object({
  orgId: z.uuid(), entityType: z.enum(["order", "project", "ticket", "conversation", "vendor_application", "brand", "team_channel", "offering", "draft"]), entityId: z.uuid(),
});
const purpose = z.enum(["general", "print_file", "reference", "deliverable", "proof", "evidence", "document"]);
const SVG_TEXT_LIMIT = 2 * 1024 * 1024;

/** Step 1: permission check, then a single-use signed upload URL for exactly one path in the caller's workspace folder. */
export async function prepareUpload(input: FileTarget & { name: string; type: string; size: number }):
  Promise<({ path: string; token: string; mime: AllowedMime }) | Fail> {
  const p = target.extend({ name: z.string().min(1).max(200), type: z.string().max(120), size: z.number().int().positive() }).safeParse(input);
  if (!p.success) return { error: "generic" };
  if (!(await getUser())) return { error: "forbidden" };
  const mime = resolveMime(p.data.name, p.data.type);
  if (!mime) return { error: "type" };
  if (p.data.size > MAX_FILE_BYTES || (mime === "image/svg+xml" && p.data.size > SVG_TEXT_LIMIT)) return { error: "size" };
  const supabase = await createClient();
  const { data: allowed, error: rpcError } = await supabase.rpc("can_attach_file", { p_org: p.data.orgId, p_type: p.data.entityType, p_id: p.data.entityId });
  if (rpcError) { console.error("[files] can_attach_file:", rpcError.message); return { error: "generic" }; }
  if (!allowed) return { error: "forbidden" };
  const path = storageKey(p.data.orgId, crypto.randomUUID(), p.data.name);
  const { data, error } = await supabase.storage.from("files").createSignedUploadUrl(path);
  if (error || !data) { console.error("[files] signed upload url:", error?.message ?? "no data"); return { error: /row-level|unauthor|denied/i.test(error?.message ?? "") ? "forbidden" : "generic" }; }
  return { path, token: data.token, mime };
}

/** Step 2: verify the uploaded bytes match the declared type, then register the file (the DB re-checks permission). */
export async function finalizeUpload(input: FileTarget & { path: string; name: string; mime: string; purpose: Purpose; note?: string }):
  Promise<{ id: string } | Fail> {
  const p = target.extend({ path: z.string().max(300), name: z.string().min(1).max(200), mime: z.string(), purpose, note: z.string().max(500).optional() }).safeParse(input);
  if (!p.success) return { error: "generic" };
  const d = p.data;
  if (!d.path.startsWith(`${d.orgId}/`)) return { error: "forbidden" };
  const mime = resolveMime(d.name, d.mime);
  if (!mime || mime !== d.mime) return { error: "type" };
  const supabase = await createClient();
  const bucket = supabase.storage.from("files");
  const { data: signed } = await bucket.createSignedUrl(d.path, 60);
  if (!signed) return { error: "missing" };

  const discard = async (error: Fail["error"]) => { await bucket.remove([d.path]); return { error } as Fail; };
  // Real size first, then read only bytes that exist (some backends stall on a range past the end of the file).
  const probe = await fetch(signed.signedUrl, { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(10000) }).catch(() => null);
  if (!probe?.ok) return { error: "missing" };
  const size = Number(probe.headers.get("content-length") ?? 0);
  if (!size) return discard("content");
  if (size > MAX_FILE_BYTES) return discard("size");
  const whole = mime === "image/svg+xml" || mime === "text/plain" || mime === "text/csv";
  const end = Math.min(size, whole ? SVG_TEXT_LIMIT : 4096) - 1;
  const res = await fetch(signed.signedUrl, { headers: { Range: `bytes=0-${end}` }, cache: "no-store", signal: AbortSignal.timeout(20000) }).catch(() => null);
  if (!res || (!res.ok && res.status !== 206)) return { error: "missing" };
  const head = new Uint8Array(await res.arrayBuffer());
  if (whole && size > SVG_TEXT_LIMIT) return discard("size");
  if (!contentMatches(mime, head)) return discard("content");

  const { data: id, error } = await supabase.rpc("register_file", {
    p_org: d.orgId, p_type: d.entityType, p_entity: d.entityId, p_path: d.path, p_name: d.name.trim().slice(0, 200),
    p_mime: mime, p_size: size, p_purpose: d.purpose, p_note: d.note ?? null,
  });
  if (error || !id) return discard(/forbidden|only the vendor|outside/.test(error?.message ?? "") ? "forbidden" : "generic");
  if (d.entityType === "order" && d.purpose === "print_file") await runPreflight(id as string, d.entityId, mime, signed.signedUrl, size);
  revalidatePath("/", "layout");
  return { id: id as string };
}

/** Automatic print-file check (advice only — never blocks the upload). */
async function runPreflight(fileId: string, orderId: string, mime: string, url: string, size: number) {
  if (!["application/pdf", "image/png", "image/jpeg"].includes(mime) || size > 40 * 1024 * 1024) return;
  try {
    const supabase = await createClient();
    const { data: item } = await supabase.from("order_items").select("selection, offerings(print_spec), categories(slug)").eq("order_id", orderId).limit(1).maybeSingle();
    const it = item as { selection?: Record<string, unknown> | null; offerings?: { print_spec?: Partial<Spec> | null } | null; categories?: { slug?: string } | null } | null;
    const spec = specFor({ selection: it?.selection, categorySlug: it?.categories?.slug, printSpec: it?.offerings?.print_spec });
    const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(30000) });
    if (!res.ok) return;
    const result = await preflight(new Uint8Array(await res.arrayBuffer()), mime, spec);
    if (!result) return;
    await supabase.rpc("record_preflight", { p_file: fileId, p_summary: result.summary, p_result: { ...result, spec } });
  } catch (e) { console.error("[files] preflight:", (e as Error).message); }
}

/** The business asks the customer for a fixed print file. */
export async function requestFileFix(_: { error?: string; ok?: string } | null, form: FormData): Promise<{ error?: string; ok?: string } | null> {
  const p = z.object({ file: z.uuid(), note: z.string().trim().min(3).max(1000) }).safeParse({ file: form.get("file"), note: form.get("note") });
  if (!p.success) return { error: "note" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("request_file_fix", { p_file: p.data.file, p_note: p.data.note });
  if (error) return { error: error.message.includes("forbidden") ? "forbidden" : "failed" };
  revalidatePath("/", "layout");
  return { ok: "fixRequested" };
}

export async function removeFile(form: FormData) {
  const id = z.uuid().parse(form.get("id"));
  const supabase = await createClient();
  await supabase.rpc("remove_file", { p_file: id });
  revalidatePath("/", "layout");
}
