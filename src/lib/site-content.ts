import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export type L10n = { he?: string; ar?: string; en?: string };
export type Banner = { id: string; placement: string; category_id: string | null; title: L10n; body: L10n; cta: L10n; href: string | null; tone: "cassis" | "blue" | "cream"; sort: number };
export type Section =
  | { type: "text"; body: L10n } | { type: "categories"; items: string[] } | { type: "businesses"; items: string[] }
  | { type: "services"; items: string[] } | { type: "deals" };
export type LandingPage = { id: string; slug: string; kind: "solution" | "business_type" | "promotion"; status: "draft" | "published"; title: L10n; intro: L10n;
  sections: Section[]; tone: "cassis" | "blue" | "cream"; starts_on: string | null; ends_on: string | null };

/** The text in the reader's language, falling back to Hebrew (the main language). */
export const pick = (o: L10n | null | undefined, locale: string) => (o?.[locale as keyof L10n] || o?.he || "").trim();

export const hasSiteContent = cache(async () => {
  const supabase = await createClient();
  const { error } = await supabase.from("site_banners").select("id").limit(1);
  return !error;
});

export async function bannersFor(placement: "home_top" | "home_mid" | "category", categoryId?: string) {
  if (!(await hasSiteContent())) return [] as Banner[];
  const supabase = await createClient();
  let q = supabase.from("site_banners").select("id,placement,category_id,title,body,cta,href,tone,sort").eq("placement", placement).eq("active", true).order("sort").limit(3);
  if (categoryId) q = q.eq("category_id", categoryId);
  const { data } = await q;
  return (data ?? []) as Banner[];
}
