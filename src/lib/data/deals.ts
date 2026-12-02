import "server-only";
import { createClient } from "@/lib/supabase/server";
import { hasPromotions } from "@/lib/data/features";

export type Deal = { id: string; org_id: string; title: string; kind: "percent" | "amount"; value: number; offering_ids: string[] | null; min_subtotal: number };

/** Public automatic deals (no coupon codes) of these businesses — RLS returns only active, current ones of approved businesses. */
export async function publicDeals(vendorIds: string[]): Promise<Deal[]> {
  if (!vendorIds.length || !(await hasPromotions())) return [];
  const supabase = await createClient();
  const { data } = await supabase.from("promotions").select("id,org_id,title,kind,value,offering_ids,min_subtotal").in("org_id", vendorIds);
  return (data ?? []) as Deal[];
}

/** The strongest deal shown for one product (percent first, then amount). */
export function dealFor(deals: Deal[], vendorId: string, offeringId: string): Deal | null {
  const list = deals.filter((d) => d.org_id === vendorId && (!d.offering_ids || d.offering_ids.includes(offeringId)));
  return list.sort((a, b) => (a.kind === b.kind ? b.value - a.value : a.kind === "percent" ? -1 : 1))[0] ?? null;
}

/** Offerings currently on a public deal (any business), for the home "deals" row: [offering id, deal]. */
export async function dealOfferings(limit = 12): Promise<{ id: string; deal: Deal }[]> {
  if (!(await hasPromotions())) return [];
  const supabase = await createClient();
  const { data } = await supabase.from("promotions").select("id,org_id,title,kind,value,offering_ids,min_subtotal").order("created_at", { ascending: false }).limit(30);
  const deals = (data ?? []) as Deal[];
  const out: { id: string; deal: Deal }[] = [];
  for (const d of deals) {
    let ids = d.offering_ids ?? [];
    if (!ids.length) {
      const { data: offs } = await supabase.from("offerings").select("id").eq("org_id", d.org_id).eq("status", "published").limit(3);
      ids = (offs ?? []).map((o) => o.id);
    }
    for (const id of ids) if (!out.some((x) => x.id === id)) out.push({ id, deal: d });
    if (out.length >= limit) break;
  }
  return out.slice(0, limit);
}
