import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { PriceRule, PublicSite, SiteType } from "@/lib/domain/outdoor";
import { portfolioUrl } from "@/lib/data/portfolio";

export const getSiteTypes = cache(async (): Promise<SiteType[]> => {
  const supabase = await createClient();
  const { data } = await supabase.from("outdoor_site_types").select("*").order("sort");
  return (data ?? []) as SiteType[];
});

/** Every site customers may book (public columns only). Numeric columns arrive as strings from PostgREST. */
export const getPublicSites = cache(async (): Promise<PublicSite[]> => {
  const supabase = await createClient();
  const { data } = await supabase.from("outdoor_public_sites").select("*").order("city").order("code").limit(5000);
  return ((data ?? []) as PublicSite[]).map((s) => ({ ...s, lat: s.lat === null ? null : Number(s.lat), lng: s.lng === null ? null : Number(s.lng), images: (s.images ?? []).map(portfolioUrl) }));
});

/** Active pricing rules of public companies (seasons, holidays, length, volume). Empty before M26. */
export const getPublicRules = cache(async (): Promise<PriceRule[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("outdoor_public_rules").select("*").limit(5000);
  if (error) return [];
  return ((data ?? []) as PriceRule[]).map((r) => ({ ...r, percent: Number(r.percent) }));
});
