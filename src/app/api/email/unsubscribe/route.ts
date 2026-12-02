import { NextResponse, type NextRequest } from "next/server";
import { unsubscribe } from "@/lib/actions/email";

/** RFC 8058 one-click unsubscribe (mail clients POST here from the List-Unsubscribe header). */
export async function POST(req: NextRequest) {
  const u = req.nextUrl.searchParams.get("u") ?? "", t = req.nextUrl.searchParams.get("t") ?? "";
  return (await unsubscribe(u, t)) ? new NextResponse(null, { status: 200 }) : NextResponse.json({ error: "invalid" }, { status: 400 });
}
