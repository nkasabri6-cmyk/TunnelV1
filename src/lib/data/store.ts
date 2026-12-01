import "server-only";
import { createClient } from "@/lib/supabase/server";

export type Listing = {
  id: string; slug: string; title: string; summary: string | null; translations: Record<string, { title?: string; summary?: string }>;
  content_locale: string; kind: string; price_from: number | null; pricing_mode: string; lead_time_days: number; cover_path: string | null;
  category_id: string; vendor_id: string; vendor_slug: string; vendor_name: string; vat_exempt: boolean;
};

export async function listings(opts: { category?: string; vendor?: string; limit?: number }) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("public_listings", { p_category: opts.category ?? null, p_vendor: opts.vendor ?? null, p_limit: opts.limit ?? 60 });
  if (error) throw error;
  return (data ?? []) as Listing[];
}

export async function vendor(slug: string) {
  const supabase = await createClient();
  const { data } = await supabase.rpc("public_vendor", { p_slug: slug });
  return data as null | { id: string; slug: string; name: string; business_types: string[]; vat_exempt: boolean;
    page: { tagline: string | null; about: string | null; service_areas: string[]; website: string | null; socials: Record<string, string> } | null };
}

export async function offering(vendorSlug: string, slug: string) {
  const supabase = await createClient();
  const { data } = await supabase.rpc("public_offering", { p_vendor_slug: vendorSlug, p_slug: slug });
  return data as null | { offering: Record<string, unknown> & { id: string; title: string; summary: string | null; description: string | null;
    content_locale: string; translations: Record<string, { title?: string; summary?: string }>; config: unknown; lead_time_days: number;
    kind: string; fulfillment: { pickup: boolean; shipping: boolean; digital: boolean }; shipping_fee: number; category_id: string };
    vendor: { id: string; slug: string; name: string; vat_exempt: boolean } };
}
