"use server";
import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { createClient } from "@/lib/supabase/server";
import { getUser } from "@/lib/session";

export type CustomerState = { error?: string; ok?: string } | null;

/** The buyer approves a proof, or asks for changes (with a note). The database checks it's really their order. */
export async function decideProof(_: CustomerState, form: FormData): Promise<CustomerState> {
  if (!(await getUser())) return { error: "forbidden" };
  const p = z.object({ order: z.uuid(), file: z.uuid(), decision: z.enum(["approved", "changes"]), note: z.string().trim().max(2000).optional() })
    .safeParse({ order: form.get("order"), file: form.get("file"), decision: form.get("decision"), note: form.get("note") || undefined });
  if (!p.success) return { error: "generic" };
  if (p.data.decision === "changes" && !p.data.note) return { error: "note" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_proof", { p_order: p.data.order, p_file: p.data.file, p_decision: p.data.decision, p_note: p.data.note ?? null });
  if (error) return { error: error.message.includes("forbidden") ? "forbidden" : error.message.includes("closed") ? "closed" : "generic" };
  revalidatePath("/[locale]/orders/[id]", "page");
  return { ok: p.data.decision };
}

/** Opens (or creates) the order's chat and shows it inside the customer app. */
export async function openCustomerChat(form: FormData) {
  const p = z.uuid().safeParse(form.get("order"));
  if (!p.success || !(await getUser())) return;
  const supabase = await createClient();
  const { data: conv } = await supabase.rpc("order_conversation", { p_order: p.data });
  if (conv) redirect({ href: `/messages/${conv}`, locale: (await getLocale()) as Locale });
}

/** A shopper without any workspace gets a personal one in one tap (named after them, customer type). */
export async function createPersonalWorkspace(form?: FormData) {
  const user = await getUser();
  if (!user) return;
  const supabase = await createClient();
  const { data: prof } = await supabase.from("profiles").select("full_name,email").eq("id", user.id).single();
  const name = (prof?.full_name || prof?.email?.split("@")[0] || "החשבון שלי").slice(0, 120);
  const slug = `me-${crypto.randomUUID().slice(0, 8)}`;
  await supabase.rpc("create_organization", { p_name: name.length >= 2 ? name : `${name}..`, p_slug: slug, p_business_types: ["customer"] });
  revalidatePath("/", "layout");
  const next = String(form?.get("next") ?? "");
  redirect({ href: /^\/(cart|request|outdoor\/campaign)(\?[A-Za-z0-9=&_-]{0,200})?$/.test(next) ? next : "/cart", locale: (await getLocale()) as Locale });
}
