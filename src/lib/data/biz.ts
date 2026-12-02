import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export type Member = { id: string; name: string };
export type ContactOption = { id: string; name: string; company: string | null; kind: string };
export type ProjectOption = { id: string; title: string };

/** Members of a workspace (RLS: memberships are visible to fellow members). */
export const getMembers = cache(async (orgId: string): Promise<Member[]> => {
  const supabase = await createClient();
  const { data } = await supabase.from("memberships").select("user_id, profiles(full_name,email)").eq("org_id", orgId);
  type Row = { user_id: string; profiles: { full_name: string | null; email: string } | null };
  return ((data ?? []) as unknown as Row[])
    .map((r) => ({ id: r.user_id, name: r.profiles?.full_name || r.profiles?.email || "—" }))
    .sort((a, b) => a.name.localeCompare(b.name));
});

export const getContactOptions = cache(async (orgId: string, kinds?: string[]): Promise<ContactOption[]> => {
  const supabase = await createClient();
  let q = supabase.from("contacts").select("id,name,company,kind").eq("org_id", orgId).eq("archived", false).order("name").limit(1000);
  if (kinds) q = q.in("kind", kinds);
  return ((await q).data ?? []) as ContactOption[];
});

export const getProjectOptions = cache(async (orgId: string): Promise<ProjectOption[]> => {
  const supabase = await createClient();
  const { data } = await supabase.from("projects").select("id,title").eq("org_id", orgId).in("status", ["planning", "active", "on_hold"]).order("title").limit(500);
  return (data ?? []) as ProjectOption[];
});

export const contactLabel = (c: { name: string; company: string | null }) => (c.company ? `${c.name} · ${c.company}` : c.name);

export const FINANCE_CATEGORIES = {
  income: ["sales", "services", "printing", "general"],
  expense: ["materials", "suppliers", "subcontractors", "salaries", "rent", "software", "advertising", "equipment", "transport", "platform_fees", "taxes", "general"],
} as const;

export const TASK_COLUMNS = ["todo", "in_progress", "review", "done"] as const;
export const PROJECT_STATUSES = ["planning", "active", "on_hold", "done", "cancelled"] as const;
export const LEAD_STAGES = ["new", "contacted", "proposal", "won", "lost"] as const;
export const CONTACT_KINDS = ["client", "lead", "supplier", "subcontractor"] as const;
export const DOC_KINDS = ["quote", "work_order", "invoice_record"] as const;
export const DOC_STATUSES = ["draft", "sent", "accepted", "rejected", "paid", "cancelled"] as const;
export const docTone = (s: string) => (s === "accepted" || s === "paid" ? "approved" : s === "sent" ? "pending" : s === "rejected" || s === "cancelled" ? "rejected" : "none");
