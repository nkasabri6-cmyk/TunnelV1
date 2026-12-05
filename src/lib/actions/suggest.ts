"use server";
import { getLocale } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { getCategoryTree } from "@/lib/data/catalog";
import { listings } from "@/lib/data/store";
import { localName } from "@/lib/domain/localized";
import { variants } from "@/lib/domain/search-words";
import type { Locale } from "@/i18n/routing";

export type Suggestion = { kind: "product" | "business" | "category"; label: string; sub?: string; href: string; count?: number };
const fold = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[֑-ׇً-ٟ]/g, "");

/**
 * Search suggestions from the live public catalog: products, businesses and categories that match what was typed so far.
 * With nothing typed: the categories that have the most published products right now (real counts, not a made-up "trending").
 */
export async function suggest(q: string): Promise<{ items: Suggestion[]; popular: boolean }> {
  const locale = (await getLocale()) as Locale;
  const prefix = locale === "he" ? "" : `/${locale}`;
  const words = fold(String(q ?? "").slice(0, 80)).split(/\s+/).filter((w) => w.length > 0).slice(0, 6);
  const [all, tree] = await Promise.all([listings({ limit: 500 }), getCategoryTree()]);
  const flat = tree.flatMap((t) => [t, ...t.children]);
  const count = new Map<string, number>();
  const parentOf = new Map(tree.flatMap((t) => t.children.map((c) => [c.id, t.id] as const)));
  for (const l of all) { count.set(l.category_id, (count.get(l.category_id) ?? 0) + 1); const p = parentOf.get(l.category_id); if (p) count.set(p, (count.get(p) ?? 0) + 1); }
  if (!words.length) {
    const top = flat.filter((c) => (count.get(c.id) ?? 0) > 0).sort((a, b) => (count.get(b.id) ?? 0) - (count.get(a.id) ?? 0)).slice(0, 6);
    return { popular: true, items: top.map((c) => ({ kind: "category", label: localName(c, locale), href: `${prefix}/c/${c.slug}`, count: count.get(c.id) ?? 0 })) };
  }
  const match = (hay: string) => { const h = fold(hay); return words.every((w) => variants(w).some((v) => h.includes(v))); };
  const cats = flat.filter((c) => match(`${c.name_he} ${c.name_ar} ${c.name_en} ${c.slug}`)).slice(0, 3)
    .map((c) => ({ kind: "category" as const, label: localName(c, locale), href: `${prefix}/c/${c.slug}`, count: count.get(c.id) ?? 0 }));
  const prods = all.filter((l) => match([l.title, l.summary ?? "", ...Object.values(l.translations ?? {}).map((x) => x.title ?? "")].join(" "))).slice(0, 5)
    .map((l) => ({ kind: "product" as const, label: (l.translations?.[locale]?.title as string | undefined) || l.title, sub: l.vendor_name, href: `${prefix}/v/${l.vendor_slug}/${l.slug}` }));
  const vendors = new Map<string, { name: string; slug: string }>();
  for (const l of all) vendors.set(l.vendor_id, { name: l.vendor_name, slug: l.vendor_slug });
  const supabase = await createClient();
  const { data: pages } = vendors.size ? await supabase.from("vendor_pages").select("org_id,tagline").in("org_id", [...vendors.keys()]) : { data: [] };
  const tag = new Map(((pages ?? []) as { org_id: string; tagline: string | null }[]).map((p) => [p.org_id, p.tagline ?? ""]));
  const biz = [...vendors.entries()].filter(([id, v]) => match(`${v.name} ${tag.get(id) ?? ""}`)).slice(0, 3)
    .map(([, v]) => ({ kind: "business" as const, label: v.name, href: `${prefix}/v/${v.slug}` }));
  return { popular: false, items: [...cats, ...prods, ...biz] };
}
