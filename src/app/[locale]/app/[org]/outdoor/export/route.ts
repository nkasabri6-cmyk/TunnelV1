import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { csvCell } from "@/lib/domain/outdoor";

/** Inventory as CSV (opens in Excel; the same columns the import accepts). Members of the company only (RLS). */
export async function GET(_: Request, { params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const supabase = await createClient();
  const { data: ws } = await supabase.from("organizations").select("id, slug").eq("slug", org).maybeSingle();
  if (!ws) return new NextResponse("Not found", { status: 404 });
  const { data } = await supabase.from("outdoor_sites").select("code,name,type_key,city,address,lat,lng,facing,width_cm,height_cm,lit,slots,price_week,price_month,min_days,print_fee,install_fee,status,listed,monthly_cost,landowner").eq("org_id", ws.id).order("code").limit(10000);
  const cols = ["code", "name", "type", "city", "address", "lat", "lng", "facing", "width_cm", "height_cm", "lit", "slots", "price_week", "price_month", "min_days", "print_fee", "install_fee", "status", "listed", "monthly_cost", "landowner"];
  const money = ["price_week", "price_month", "print_fee", "install_fee", "monthly_cost"];
  const lines = [cols.join(","), ...(data ?? []).map((r) => cols.map((c) => {
    const v = (r as Record<string, unknown>)[c === "type" ? "type_key" : c];
    return csvCell(money.includes(c) && typeof v === "number" ? v / 100 : v);
  }).join(","))];
  return new NextResponse("﻿" + lines.join("\r\n"), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${ws.slug}-sites.csv"`, "cache-control": "no-store" } });
}
