import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { csvCell } from "@/lib/domain/outdoor";

/** Income and expense entries for a period as CSV for the accountant (finance.view only, enforced by RLS). Amounts in ₪. */
export async function GET(req: Request, { params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const u = new URL(req.url);
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  const from = iso.test(u.searchParams.get("from") ?? "") ? u.searchParams.get("from")! : `${new Date().getUTCFullYear()}-01-01`;
  const to = iso.test(u.searchParams.get("to") ?? "") ? u.searchParams.get("to")! : new Date().toISOString().slice(0, 10);
  const supabase = await createClient();
  const { data: ws } = await supabase.from("organizations").select("id, slug").eq("slug", org).maybeSingle();
  if (!ws) return new NextResponse("Not found", { status: 404 });
  const { data, error } = await supabase.from("finance_entries")
    .select("entry_date,kind,category,description,amount,vat,source,is_media,contacts(name),projects(title)")
    .eq("org_id", ws.id).gte("entry_date", from).lte("entry_date", to).order("entry_date").limit(20000);
  if (error) return new NextResponse("Forbidden", { status: 403 });
  const cols = ["date", "kind", "category", "description", "contact", "project", "amount_before_vat", "vat", "total", "source", "media_budget"];
  type R = { entry_date: string; kind: string; category: string; description: string | null; amount: number; vat: number; source: string; is_media: boolean; contacts: { name: string } | null; projects: { title: string } | null };
  const lines = [cols.join(","), ...((data ?? []) as unknown as R[]).map((r) => [r.entry_date, r.kind, r.category, r.description, r.contacts?.name, r.projects?.title,
    r.amount / 100, r.vat / 100, (r.amount + r.vat) / 100, r.source, r.is_media ? "yes" : "no"].map(csvCell).join(","))];
  return new NextResponse("﻿" + lines.join("\r\n"), { headers: { "content-type": "text/csv; charset=utf-8",
    "content-disposition": `attachment; filename="${ws.slug}-finance-${from}-${to}.csv"`, "cache-control": "no-store" } });
}
