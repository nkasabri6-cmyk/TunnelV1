"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export type OpsState = { error?: string; ok?: string; detail?: string } | null;
const uuid = z.uuid();
const KINDS = ["production_run", "shoot", "measurement", "installation", "event", "delivery", "meeting", "other"] as const;
const err = (m: string): OpsState => m.includes("resource busy") ? { error: "busy", detail: m.split("resource busy: ")[1] } : m.includes("row-level") || m.includes("forbidden") ? { error: "forbidden" }
  : m.includes("check constraint") && m.includes("jobs") ? { error: "time" } : { error: "failed" };
const done = () => revalidatePath("/", "layout");
const opt = (v: FormDataEntryValue | null) => (uuid.safeParse(v).success ? String(v) : null);

/** Create or update a job; measurements and checklist come as JSON from the editor. */
export async function saveJob(_: OpsState, f: FormData): Promise<OpsState> {
  if (!(await getUser())) return { error: "forbidden" };
  const id = f.get("id") ? uuid.safeParse(f.get("id")) : null;
  const p = z.object({ org: uuid, kind: z.enum(KINDS), title: z.string().trim().min(2).max(160), starts: z.string().min(10), ends: z.string().min(10), location: z.string().trim().max(200),
    status: z.enum(["planned", "in_progress", "done", "cancelled"]).optional(), notes: z.string().max(4000) })
    .safeParse({ org: f.get("org"), kind: f.get("kind"), title: f.get("title"), starts: f.get("starts"), ends: f.get("ends"), location: String(f.get("location") ?? ""),
      status: f.get("status") ?? undefined, notes: String(f.get("notes") ?? "") });
  if (!p.success || (id && !id.success)) return { error: "validation" };
  const starts = new Date(p.data.starts), ends = new Date(p.data.ends);
  if (Number.isNaN(starts.getTime()) || Number.isNaN(ends.getTime())) return { error: "validation" };
  if (ends <= starts) return { error: "time" };
  let checklist: unknown = [], measurements: unknown = [];
  try {
    checklist = z.array(z.object({ text: z.string().trim().min(1).max(200), done: z.boolean() })).max(60).parse(JSON.parse(String(f.get("checklist") || "[]")));
    measurements = z.array(z.object({ label: z.string().trim().max(80), width_cm: z.number().min(0).max(100000), height_cm: z.number().min(0).max(100000), qty: z.number().int().min(1).max(10000), material: z.string().trim().max(80) })).max(60)
      .parse(JSON.parse(String(f.get("measurements") || "[]")));
  } catch { return { error: "validation" }; }
  const row = { org_id: p.data.org, kind: p.data.kind, title: p.data.title, starts_at: starts.toISOString(), ends_at: ends.toISOString(), location: p.data.location || null,
    client_id: opt(f.get("client")), project_id: opt(f.get("project")), notes: p.data.notes || null, checklist, measurements, ...(p.data.status ? { status: p.data.status } : {}) };
  const supabase = await createClient();
  if (id?.success) {
    const { error } = await supabase.from("jobs").update(row).eq("id", id.data);
    if (error) return err(error.message);
    done(); return { ok: "saved" };
  }
  const { data, error } = await supabase.from("jobs").insert(row).select("id").single();
  if (error) return err(error.message);
  redirect(`/${String(f.get("locale") ?? "he")}/app/${String(f.get("slug") ?? "")}/operations/job/${data.id}`);
}

export async function addCrew(_: OpsState, f: FormData): Promise<OpsState> {
  const job = uuid.safeParse(f.get("job")); const user = uuid.safeParse(f.get("user"));
  if (!job.success || !user.success || !(await getUser())) return { error: "validation" };
  const supabase = await createClient();
  const { error } = await supabase.from("job_crew").insert({ job_id: job.data, user_id: user.data, role: String(f.get("role") ?? "").trim().slice(0, 60) || null });
  if (error) return err(error.message);
  done(); return { ok: "saved" };
}
export async function removeCrew(_: OpsState, f: FormData): Promise<OpsState> {
  const job = uuid.safeParse(f.get("job")); const user = uuid.safeParse(f.get("user"));
  if (!job.success || !user.success || !(await getUser())) return { error: "validation" };
  const supabase = await createClient();
  const { error } = await supabase.from("job_crew").delete().eq("job_id", job.data).eq("user_id", user.data);
  if (error) return err(error.message);
  done(); return { ok: "saved" };
}
export async function addJobResource(_: OpsState, f: FormData): Promise<OpsState> {
  const job = uuid.safeParse(f.get("job")); const res = uuid.safeParse(f.get("resource")); const qty = Number(f.get("qty") || 1);
  if (!job.success || !res.success || !(qty > 0 && qty < 1e6) || !(await getUser())) return { error: "validation" };
  const supabase = await createClient();
  const { error } = await supabase.from("job_resources").upsert({ job_id: job.data, resource_id: res.data, qty }, { onConflict: "job_id,resource_id" });
  if (error) return err(error.message);
  done(); return { ok: "saved" };
}
export async function removeJobResource(_: OpsState, f: FormData): Promise<OpsState> {
  const job = uuid.safeParse(f.get("job")); const res = uuid.safeParse(f.get("resource"));
  if (!job.success || !res.success || !(await getUser())) return { error: "validation" };
  const supabase = await createClient();
  const { error } = await supabase.from("job_resources").delete().eq("job_id", job.data).eq("resource_id", res.data);
  if (error) return err(error.message);
  done(); return { ok: "saved" };
}

export async function saveResource(_: OpsState, f: FormData): Promise<OpsState> {
  if (!(await getUser())) return { error: "forbidden" };
  const p = z.object({ org: uuid, kind: z.enum(["machine", "equipment", "vehicle", "location", "material"]), name: z.string().trim().min(1).max(120), unit: z.string().trim().max(20),
    stock: z.union([z.literal(""), z.coerce.number().min(-999999).max(1e9)]), min: z.union([z.literal(""), z.coerce.number().min(0).max(1e9)]) })
    .safeParse({ org: f.get("org"), kind: f.get("kind"), name: f.get("name"), unit: String(f.get("unit") ?? ""), stock: String(f.get("stock") ?? ""), min: String(f.get("min") ?? "") });
  if (!p.success) return { error: "validation" };
  const material = p.data.kind === "material";
  const supabase = await createClient();
  const { error } = await supabase.from("resources").insert({ org_id: p.data.org, kind: p.data.kind, name: p.data.name, unit: material ? p.data.unit || null : null,
    stock: material && p.data.stock !== "" ? p.data.stock : null, min_stock: material && p.data.min !== "" ? p.data.min : null });
  if (error) return err(error.message);
  done(); return { ok: "saved" };
}
export async function adjustStock(_: OpsState, f: FormData): Promise<OpsState> {
  const id = uuid.safeParse(f.get("id")); const stock = Number(f.get("stock"));
  if (!id.success || !Number.isFinite(stock) || !(await getUser())) return { error: "validation" };
  const supabase = await createClient();
  const { error } = await supabase.from("resources").update({ stock }).eq("id", id.data);
  if (error) return err(error.message);
  done(); return { ok: "saved" };
}
export async function toggleResource(_: OpsState, f: FormData): Promise<OpsState> {
  const id = uuid.safeParse(f.get("id")); if (!id.success || !(await getUser())) return { error: "validation" };
  const supabase = await createClient();
  const { error } = await supabase.from("resources").update({ active: f.get("active") === "true" }).eq("id", id.data);
  if (error) return err(error.message);
  done(); return { ok: "saved" };
}

export async function logTime(_: OpsState, f: FormData): Promise<OpsState> {
  const u = await getUser(); if (!u) return { error: "forbidden" };
  const p = z.object({ org: uuid, minutes: z.coerce.number().int().min(1).max(1440), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), note: z.string().trim().max(500) })
    .safeParse({ org: f.get("org"), minutes: f.get("minutes"), date: f.get("date"), note: String(f.get("note") ?? "") });
  if (!p.success) return { error: "validation" };
  const supabase = await createClient();
  const { error } = await supabase.from("time_entries").insert({ org_id: p.data.org, user_id: u.id, minutes: p.data.minutes, work_date: p.data.date, note: p.data.note || null,
    job_id: opt(f.get("job")), project_id: opt(f.get("project")), billable: f.get("billable") === "on" });
  if (error) return err(error.message);
  done(); return { ok: "saved" };
}

/** Influencer / creator media kit (audience numbers are self-reported and labelled so). */
export async function saveMediaKit(_: OpsState, f: FormData): Promise<OpsState> {
  if (!(await getUser())) return { error: "forbidden" };
  const org = uuid.safeParse(f.get("org")); if (!org.success) return { error: "validation" };
  const list = (k: string, max: number) => String(f.get(k) ?? "").split(",").map((x) => x.trim()).filter(Boolean).slice(0, max).map((x) => x.slice(0, 60));
  let audience: unknown, rates: unknown;
  try {
    audience = z.array(z.object({ network: z.string().max(30), handle: z.string().max(80), followers: z.number().int().min(0).max(1e10), avg_views: z.number().int().min(0).max(1e10).nullable(), engagement: z.number().min(0).max(100).nullable() })).max(10)
      .parse(JSON.parse(String(f.get("audience") || "[]")));
    rates = z.array(z.object({ deliverable: z.string().trim().min(1).max(80), price: z.number().int().min(0).max(1e9) })).max(20).parse(JSON.parse(String(f.get("rates") || "[]")));
  } catch { return { error: "validation" }; }
  const supabase = await createClient();
  const { error } = await supabase.from("media_kits").upsert({ org_id: org.data, headline: String(f.get("headline") ?? "").trim().slice(0, 120) || null, about: String(f.get("about") ?? "").trim().slice(0, 2000) || null,
    audience, rates, topics: list("topics", 12), brands: list("brands", 20), published: f.get("published") === "on" }, { onConflict: "org_id" });
  if (error) return err(error.message);
  done(); return { ok: "saved" };
}

/** 13.3: put a production run on the free machine with the lightest week. */
export async function assignMachine(_: OpsState, f: FormData): Promise<OpsState> {
  const job = uuid.safeParse(f.get("job"));
  if (!job.success || !(await getUser())) return { error: "validation" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("assign_machine", { p_job: job.data });
  if (error) return error.message.includes("no free machine") ? { error: "noMachine" } : error.message.includes("already assigned") ? { error: "hasMachine" } : err(error.message);
  done(); return { ok: "machineAssigned", detail: String(data) } as OpsState;
}
