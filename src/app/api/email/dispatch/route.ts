import { NextResponse, type NextRequest } from "next/server";
import { dispatchQueue } from "@/lib/email/dispatch";

/** Called every minute by Vercel Cron (Authorization: Bearer CRON_SECRET). */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET ?? "";
  if (secret.length < 16 || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json(await dispatchQueue());
}
