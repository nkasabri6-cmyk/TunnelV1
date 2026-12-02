"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { offeringConfigSchema } from "@/lib/domain/pricing";

export type BookingState = { error?: string; ok?: string } | null;
export type Day = { day: string; available: boolean; left: number };
const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Public: availability for a product for the next days (computed from real orders, blocks and settings). */
export async function bookingCalendar(offeringId: string, from: string, days = 35): Promise<Day[]> {
  if (!uuid.safeParse(offeringId).success || !date.safeParse(from).success) return [];
  const supabase = await createClient();
  const { data } = await supabase.rpc("offering_calendar", { p_offering: offeringId, p_from: from, p_days: Math.min(Math.max(days, 1), 120) });
  return (data ?? []) as Day[];
}

/** Business: turn booking by date on/off and set capacity, notice, horizon and working weekdays. */
export async function saveBooking(_: BookingState, form: FormData): Promise<BookingState> {
  const p = z.object({
    id: uuid, enabled: z.boolean(), capacity: z.coerce.number().int().min(1).max(50), min_notice_days: z.coerce.number().int().min(0).max(60),
    horizon_days: z.coerce.number().int().min(7).max(365), weekdays: z.array(z.coerce.number().int().min(0).max(6)).min(1).max(7),
  }).safeParse({ id: form.get("id"), enabled: form.get("enabled") === "on", capacity: form.get("capacity"), min_notice_days: form.get("min_notice_days"),
    horizon_days: form.get("horizon_days"), weekdays: form.getAll("weekdays") });
  if (!p.success) return { error: "validation" };
  const supabase = await createClient();
  const { data: f } = await supabase.from("offerings").select("config").eq("id", p.data.id).maybeSingle();
  if (!f) return { error: "forbidden" };
  const { id, ...booking } = p.data;
  const cfg = offeringConfigSchema.safeParse({ ...(f.config as object), booking });
  if (!cfg.success) return { error: "validation" };
  const { data, error } = await supabase.from("offerings").update({ config: cfg.data }).eq("id", id).select("id");
  if (error || !data?.length) return { error: "forbidden" };
  revalidatePath("/", "layout");
  return { ok: "saved" };
}

export async function blockDay(_: BookingState, form: FormData): Promise<BookingState> {
  const p = z.object({ org: uuid, offering: z.union([z.literal(""), uuid]), day: date, note: z.string().max(200) })
    .safeParse({ org: form.get("org"), offering: form.get("offering") ?? "", day: form.get("day"), note: form.get("note") ?? "" });
  if (!p.success) return { error: "validation" };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "forbidden" };
  const { error } = await supabase.from("booking_blocks").insert({ org_id: p.data.org, offering_id: p.data.offering || null, day: p.data.day, note: p.data.note || null, created_by: user.id });
  if (error) return { error: "forbidden" };
  revalidatePath("/", "layout");
  return { ok: "blocked" };
}

export async function unblockDay(form: FormData) {
  const id = uuid.parse(form.get("id"));
  const supabase = await createClient();
  await supabase.from("booking_blocks").delete().eq("id", id);
  revalidatePath("/", "layout");
}
