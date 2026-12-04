"use server";
import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export type LeadState = { error?: string; ok?: string; thankYou?: string | null } | null;

export async function saveLeadForm(_: LeadState, f: FormData): Promise<LeadState> {
  if (!(await getUser())) return { error: "forbidden" };
  const p = z.object({ org: z.uuid(), id: z.uuid().optional(), slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(40),
    title: z.string().trim().min(2).max(120), intro: z.string().trim().max(1000).optional(), thankYou: z.string().trim().max(300).optional(), deal: z.string().trim().max(120).optional() })
    .safeParse({ org: f.get("org"), id: f.get("id") || undefined, slug: f.get("slug"), title: f.get("title"), intro: f.get("intro") || undefined,
      thankYou: f.get("thank_you") || undefined, deal: f.get("deal_title") || undefined });
  if (!p.success) return { error: p.error.issues[0]?.path[0] === "slug" ? "slug" : "validation" };
  const d = p.data;
  const row = { slug: d.slug, title: d.title, intro: d.intro ?? null, thank_you: d.thankYou ?? null, deal_title: d.deal ?? null,
    ask_email: f.get("ask_email") === "on", ask_message: f.get("ask_message") === "on", active: f.get("active") === "on" };
  const supabase = await createClient();
  const { error } = d.id ? await supabase.from("lead_forms").update(row).eq("id", d.id).eq("org_id", d.org) : await supabase.from("lead_forms").insert({ ...row, org_id: d.org });
  if (error) return { error: error.code === "23505" ? "duplicate" : error.message.includes("row-level") ? "forbidden" : "failed" };
  revalidatePath("/[locale]/app/[org]/clients/forms", "page");
  return { ok: d.id ? "saved" : "created" };
}

/** Public submission from the lead page. */
export async function submitLead(_: LeadState, f: FormData): Promise<LeadState> {
  const form = z.uuid().safeParse(f.get("form"));
  if (!form.success) return { error: "failed" };
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim();
  const visitor = createHash("sha256").update(`${ip}|${h.get("user-agent") ?? ""}|${form.data}`).digest("hex").slice(0, 32);
  const s = (k: string, max: number) => String(f.get(k) ?? "").trim().slice(0, max);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("submit_lead_form", {
    p_form: form.data, p_name: s("name", 120), p_phone: s("phone", 30), p_email: s("email", 200), p_message: s("message", 2000),
    p_utm: { source: s("utm_source", 80), medium: s("utm_medium", 80), campaign: s("utm_campaign", 120) },
    p_referrer: s("referrer", 300) || null, p_visitor: visitor, p_trap: s("website", 200) || null,
  });
  const r = data as { ok?: boolean; error?: string; thank_you?: string | null } | null;
  if (error || !r?.ok) return { error: r?.error ?? "failed" };
  return { ok: "sent", thankYou: r.thank_you ?? null };
}
