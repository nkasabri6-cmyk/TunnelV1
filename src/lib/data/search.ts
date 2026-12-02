import "server-only";
import { createClient } from "@/lib/supabase/server";
import { getCategoryTree, type Category } from "@/lib/data/catalog";
import { listings, type Listing } from "@/lib/data/store";
import { regionAreas } from "@/lib/domain/regions";
import type { VendorCardData, WorkCardData } from "@/components/feed/feed";
import { variants } from "@/lib/domain/search-words";

export type SearchFilters = { q: string; cat?: string; area?: string; max?: number; lead?: number; digital?: boolean; rating?: number; sort?: "relevance" | "price" | "rating" | "fast" };
export type SearchResult = { products: Listing[]; vendors: VendorCardData[]; works: WorkCardData[]; categories: (Category & { parent: Category | null })[]; total: number };

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[֑-ׇً-ٟ]/g, "");
const has = (hay: string, w: string) => variants(w).some((v) => hay.includes(v));

/**
 * Marketplace search over real data: products (title, summary, translations, category, seller) and businesses (name, tagline, types),
 * with filters for category, area, max price, delivery time, digital delivery and minimum rating. Every query word must match.
 * Runs on the public catalog functions (no extra database objects). For a much larger catalog this moves into SQL with an index.
 */
export async function searchMarket(f: SearchFilters, locale: string): Promise<SearchResult> {
  const supabase = await createClient();
  const words = norm(f.q).split(/\s+/).filter((w) => w.length > 1).slice(0, 6);
  const tree = await getCategoryTree();
  const flat = tree.flatMap((t) => [{ ...t, parent: null as Category | null }, ...t.children.map((c) => ({ ...c, parent: t as Category }))]);
  const catName = new Map(flat.map((c) => [c.id, `${c.name_he} ${c.name_ar} ${c.name_en} ${c.slug} ${c.parent ? `${c.parent.name_he} ${c.parent.name_ar} ${c.parent.name_en} ${c.parent.slug}` : ""}`]));
  const catIds = f.cat ? new Set(flat.filter((c) => c.slug === f.cat || c.parent?.slug === f.cat).map((c) => c.id)) : null;

  const all = await listings({ limit: 500 });
  const vendorIds = [...new Set(all.map((l) => l.vendor_id))];
  const [{ data: pages }, { data: cards }, { data: ful }] = await Promise.all([
    vendorIds.length ? supabase.from("vendor_pages").select("org_id,service_areas,tagline").in("org_id", vendorIds) : Promise.resolve({ data: [] }),
    vendorIds.length ? supabase.rpc("vendor_cards", { p_ids: vendorIds }) : Promise.resolve({ data: [] }),
    f.digital ? supabase.from("offerings").select("id,fulfillment").in("id", all.map((l) => l.id)) : Promise.resolve({ data: null }),
  ]);
  const vcard = new Map(((cards ?? []) as VendorCardData[]).map((v) => [v.id, v]));
  const areasOf = new Map(((pages ?? []) as { org_id: string; service_areas: string[] }[]).map((p) => [p.org_id, p.service_areas ?? []]));
  const digitalIds = ful ? new Set((ful as { id: string; fulfillment: { digital?: boolean } }[]).filter((x) => x.fulfillment?.digital).map((x) => x.id)) : null;
  const region = f.area ? new Set<string>(regionAreas(f.area)) : null;
  const inArea = (vendor: string) => !region || (areasOf.get(vendor) ?? []).some((a) => region.has(a));
  const rated = (vendor: string) => !f.rating || (Number(vcard.get(vendor)?.rating ?? 0) >= f.rating);

  const score = (l: Listing) => {
    const title = norm(`${l.title} ${Object.values(l.translations ?? {}).map((t) => t.title ?? "").join(" ")}`);
    const hay = norm(`${title} ${l.summary ?? ""} ${Object.values(l.translations ?? {}).map((t) => t.summary ?? "").join(" ")} ${catName.get(l.category_id) ?? ""} ${l.vendor_name}`);
    if (!words.every((w) => has(hay, w))) return -1;
    return words.reduce((n, w) => n + (has(title, w) ? 3 : 0) + (has(norm(catName.get(l.category_id) ?? ""), w) ? 2 : 0), 1);
  };
  let products = all
    .map((l) => ({ l, s: score(l) }))
    .filter(({ l, s }) => s >= 0 && (!catIds || catIds.has(l.category_id)) && (f.max == null || (l.price_from ?? Infinity) <= f.max * 100)
      && (f.lead == null || l.lead_time_days <= f.lead) && (!digitalIds || digitalIds.has(l.id)) && inArea(l.vendor_id) && rated(l.vendor_id));
  const sort = f.sort ?? "relevance";
  products.sort((a, b) =>
    sort === "price" ? (a.l.price_from ?? Infinity) - (b.l.price_from ?? Infinity)
    : sort === "fast" ? a.l.lead_time_days - b.l.lead_time_days
    : sort === "rating" ? Number(vcard.get(b.l.vendor_id)?.rating ?? 0) - Number(vcard.get(a.l.vendor_id)?.rating ?? 0)
    : b.s - a.s);

  const vendors = [...vcard.values()].filter((v) => {
    if (!inArea(v.id) || !rated(v.id)) return false;
    if (catIds && !all.some((l) => l.vendor_id === v.id && catIds.has(l.category_id))) return false;
    if (!words.length) return !!(f.cat || f.area);
    const hay = norm(`${v.name} ${v.tagline ?? ""} ${(v.types ?? []).join(" ")} ${all.filter((l) => l.vendor_id === v.id).map((l) => catName.get(l.category_id)).join(" ")}`);
    return words.every((w) => has(hay, w));
  }).sort((a, b) => Number(b.rating ?? 0) - Number(a.rating ?? 0)).slice(0, 12);

  // portfolio work: title or client matches the words (only from businesses that pass the area / rating / category filters)
  let works: WorkCardData[] = [];
  if (words.length) {
    const { data: items } = await supabase.from("portfolio_items").select("id,title,client_name,images,org_id").eq("published", true).in("org_id", vendorIds).limit(300);
    works = ((items ?? []) as { id: string; title: string; client_name: string | null; images: string[]; org_id: string }[])
      .filter((w) => inArea(w.org_id) && rated(w.org_id) && (!catIds || all.some((l) => l.vendor_id === w.org_id && catIds.has(l.category_id)))
        && words.every((x) => has(norm(`${w.title} ${w.client_name ?? ""} ${vcard.get(w.org_id)?.name ?? ""}`), x)))
      .slice(0, 12)
      .map((w) => ({ id: w.id, title: w.title, image: w.images[0], vendor_slug: vcard.get(w.org_id)?.slug ?? "", vendor_name: vcard.get(w.org_id)?.name ?? "" }));
  }

  const categories = words.length ? flat.filter((c) => words.every((w) => has(norm(catName.get(c.id) ?? ""), w))).slice(0, 8) : [];
  void locale;
  return { products: products.map((x) => x.l).slice(0, 60), vendors, works, categories, total: products.length };
}
