"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "@/i18n/navigation";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { getMyWorkspaces, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export type CampaignState = { error?: string; ok?: string } | null;
const uuid = z.uuid();
const shekels = z.union([z.literal(""), z.coerce.number().min(0).max(1_000_000)]);
const day = z.union([z.literal(""), z.iso.date()]);

function key(msg: string) {
  if (msg.includes("own business")) return "ownBusiness";
  if (msg.includes("forbidden") || msg.includes("row-level")) return "forbidden";
  return "failed";
}

export async function createCampaign(_: CampaignState, f: FormData): Promise<CampaignState> {
  const user = await getUser();
  if (!user) return { error: "forbidden" };
  const parsed = z.object({ org: uuid, name: z.string().trim().min(2).max(80), goal: z.string().trim().max(1000), budget: shekels, starts: day, ends: day,
    project: z.union([z.literal(""), uuid]) }).safeParse(Object.fromEntries(["org", "name", "goal", "budget", "starts", "ends", "project"].map((k) => [k, String(f.get(k) ?? "")])));
  if (!parsed.success) return { error: "validation" };
  const cats = f.getAll("category").map(String).filter((x) => uuid.safeParse(x).success).slice(0, 12);
  if (cats.length === 0) return { error: "needLine" };
  const d = parsed.data;
  if (!(await getMyWorkspaces()).some((w) => w.id === d.org)) return { error: "forbidden" };
  const supabase = await createClient();
  const { data: c, error } = await supabase.from("buyer_campaigns").insert({
    buyer_org_id: d.org, created_by: user.id, name: d.name, goal: d.goal || null, budget: d.budget === "" ? null : Math.round(d.budget * 100),
    starts_on: d.starts || null, ends_on: d.ends || null, project_id: d.project || null,
  }).select("id").single();
  if (error || !c) return { error: error ? key(error.message) : "failed" };
  const { data: names } = await supabase.from("categories").select("id, name_he, name_ar, name_en").in("id", cats);
  const locale = await getLocale();
  const nameOf = (id: string) => { const r = (names ?? []).find((n) => n.id === id); return r ? (r[`name_${locale}` as "name_he"] || r.name_he) : "—"; };
  const { error: e2 } = await supabase.from("campaign_lines").insert(cats.map((cat, i) => ({ campaign_id: c.id, category_id: cat, title: nameOf(cat), sort: (i + 1) * 10 })));
  if (e2) return { error: key(e2.message) };
  revalidatePath("/campaigns");
  redirect({ href: `/campaigns/${c.id}`, locale });
  return null;
}

/** Edit one part: title, brief, budget, due date, dependency (only before it is sent). */
export async function saveLine(_: CampaignState, f: FormData): Promise<CampaignState> {
  if (!(await getUser())) return { error: "forbidden" };
  const parsed = z.object({ id: uuid, title: z.string().trim().min(2).max(120), brief: z.string().trim().max(2000), budget: shekels, due: day,
    after: z.union([z.literal(""), uuid]) }).safeParse(Object.fromEntries(["id", "title", "brief", "budget", "due", "after"].map((k) => [k, String(f.get(k) ?? "")])));
  if (!parsed.success) return { error: "validation" };
  const d = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.from("campaign_lines").update({ title: d.title, brief: d.brief || null, budget: d.budget === "" ? null : Math.round(d.budget * 100),
    due_on: d.due || null, depends_on: d.after && d.after !== d.id ? d.after : null }).eq("id", d.id).is("quote_request_id", null).select("campaign_id");
  if (error || !data?.length) return { error: error ? key(error.message) : "forbidden" };
  revalidatePath(`/campaigns/${data[0].campaign_id}`);
  return { ok: "saved" };
}

export async function addLine(_: CampaignState, f: FormData): Promise<CampaignState> {
  if (!(await getUser())) return { error: "forbidden" };
  const c = uuid.safeParse(f.get("campaign")), cat = uuid.safeParse(f.get("category"));
  if (!c.success || !cat.success) return { error: "validation" };
  const supabase = await createClient();
  const [{ data: catRow }, { count }] = await Promise.all([
    supabase.from("categories").select("name_he, name_ar, name_en").eq("id", cat.data).single(),
    supabase.from("campaign_lines").select("id", { count: "exact", head: true }).eq("campaign_id", c.data),
  ]);
  const locale = await getLocale();
  const title = catRow ? (catRow[`name_${locale}` as "name_he"] || catRow.name_he) : "—";
  const { error } = await supabase.from("campaign_lines").insert({ campaign_id: c.data, category_id: cat.data, title, sort: ((count ?? 0) + 1) * 10 });
  if (error) return { error: key(error.message) };
  revalidatePath(`/campaigns/${c.data}`);
  return { ok: "saved" };
}

export async function removeLine(_: CampaignState, f: FormData): Promise<CampaignState> {
  if (!(await getUser())) return { error: "forbidden" };
  const id = uuid.safeParse(f.get("id"));
  if (!id.success) return { error: "validation" };
  const supabase = await createClient();
  const { data, error } = await supabase.from("campaign_lines").delete().eq("id", id.data).is("quote_request_id", null).select("campaign_id");
  if (error || !data?.length) return { error: error ? key(error.message) : "forbidden" };
  revalidatePath(`/campaigns/${data[0].campaign_id}`);
  return { ok: "saved" };
}

/** Send a part to one business (or to the whole field) as a real quote request. */
export async function sendLine(_: CampaignState, f: FormData): Promise<CampaignState> {
  if (!(await getUser())) return { error: "forbidden" };
  const id = uuid.safeParse(f.get("id"));
  const vendor = String(f.get("vendor") ?? "");
  if (!id.success || (vendor && !uuid.safeParse(vendor).success)) return { error: "validation" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("send_campaign_line", { p_line: id.data, p_vendor: vendor || null });
  if (error) return { error: key(error.message) };
  revalidatePath("/campaigns", "layout");
  return { ok: "sent" };
}

export async function setCampaignStatus(_: CampaignState, f: FormData): Promise<CampaignState> {
  if (!(await getUser())) return { error: "forbidden" };
  const id = uuid.safeParse(f.get("id")), st = z.enum(["completed", "cancelled", "active"]).safeParse(f.get("status"));
  if (!id.success || !st.success) return { error: "validation" };
  const supabase = await createClient();
  const { data, error } = await supabase.from("buyer_campaigns").update({ status: st.data }).eq("id", id.data).select("id");
  if (error || !data?.length) return { error: error ? key(error.message) : "forbidden" };
  revalidatePath(`/campaigns/${id.data}`);
  return { ok: "saved" };
}

/** B2B: file a purchase under one of the buying business's projects. */
export async function assignOrderProject(_: CampaignState, f: FormData): Promise<CampaignState> {
  if (!(await getUser())) return { error: "forbidden" };
  const order = uuid.safeParse(f.get("order")); const project = String(f.get("project") ?? "");
  if (!order.success || (project && !uuid.safeParse(project).success)) return { error: "validation" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_order_project", { p_order: order.data, p_project: project || null });
  if (error) return { error: key(error.message) };
  revalidatePath("/app", "layout");
  return { ok: "saved" };
}
