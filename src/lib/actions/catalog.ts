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
