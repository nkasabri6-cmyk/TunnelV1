import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export type Category = {
  id: string; parent_id: string | null; slug: string; name_he: string; name_ar: string; name_en: string;
  offering_kind: "product" | "service" | "mixed"; sort: number;
};
export type CategoryNode = Category & { children: Category[] };

const COLS = "id,parent_id,slug,name_he,name_ar,name_en,offering_kind,sort";

export const getCategoryTree = cache(async (): Promise<CategoryNode[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("categories").select(COLS).eq("is_active", true).order("sort");
  if (error) throw error;
  const rows = (data ?? []) as Category[];
  const tops = rows.filter((r) => !r.parent_id);
  return tops.map((t) => ({ ...t, children: rows.filter((r) => r.parent_id === t.id) }));
});

export async function getCategory(slug: string) {
  const tree = await getCategoryTree();
  for (const top of tree) {
    if (top.slug === slug) return { category: top as Category, parent: null, children: top.children };
    const child = top.children.find((c) => c.slug === slug);
    if (child) return { category: child, parent: top as Category, children: [] as Category[] };
  }
  return null;
}

/** Text search over category names in all three languages (case-insensitive, all words must match). */
export async function searchCategories(q: string) {
  const words = q.toLowerCase().split(/\s+/).filter((w) => w.length > 1).slice(0, 5);
  if (!words.length) return [];
  const tree = await getCategoryTree();
  const flat = tree.flatMap((t) => [{ ...t, parent: null as Category | null }, ...t.children.map((c) => ({ ...c, parent: t as Category }))]);
  return flat.filter((c) => {
    const hay = `${c.name_he} ${c.name_ar} ${c.name_en} ${c.slug} ${c.parent ? `${c.parent.name_he} ${c.parent.name_ar} ${c.parent.name_en}` : ""}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}
