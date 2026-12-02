"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { AREA_COOKIE, isRegion } from "@/lib/domain/regions";
import { createClient } from "@/lib/supabase/server";
import { getUser } from "@/lib/session";

/** Remembers the visitor's region (no account needed). */
export async function setArea(form: FormData) {
  const area = String(form.get("area") ?? "");
  const jar = await cookies();
  if (isRegion(area)) jar.set(AREA_COOKIE, area, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  else jar.delete(AREA_COOKIE);
  revalidatePath("/[locale]", "page");
}

export async function toggleFavorite(form: FormData) {
  const user = await getUser();
  const p = z.object({ org: z.uuid(), on: z.enum(["true", "false"]), back: z.string().startsWith("/").max(200) })
    .safeParse({ org: form.get("org"), on: form.get("on"), back: form.get("back") });
  if (!p.success) return;
  if (!user) { redirect({ href: `/login?next=${encodeURIComponent(p.data.back)}`, locale: (await getLocale()) as Locale }); return; }
  const supabase = await createClient();
  if (p.data.on === "true") await supabase.from("favorites").upsert({ user_id: user.id, org_id: p.data.org });
  else await supabase.from("favorites").delete().eq("user_id", user.id).eq("org_id", p.data.org);
  revalidatePath(`/[locale]${p.data.back === "/" ? "" : p.data.back}`, "page");
}

/** "Order again": copies the items of a past order (same options and brief) into the cart, if still on sale. */
export async function orderAgain(form: FormData) {
  const user = await getUser();
  const p = z.uuid().safeParse(form.get("order"));
  if (!user || !p.success) return;
  const supabase = await createClient();
  const { data: items } = await supabase.from("order_items").select("offering_id,selection,brief").eq("order_id", p.data);
  let added = 0;
  for (const i of items ?? []) {
    if (!i.offering_id) continue;
    const { data: priced } = await supabase.rpc("price_offering", { p_offering: i.offering_id, p_sel: i.selection });
    if (!(priced as { ok?: boolean } | null)?.ok) continue;
    const { error } = await supabase.from("cart_items").insert({ user_id: user.id, offering_id: i.offering_id, selection: i.selection, brief: i.brief });
    if (!error) added++;
  }
  redirect({ href: added ? "/cart?again=1" : "/cart?again=0", locale: (await getLocale()) as Locale });
}
