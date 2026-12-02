import { NextResponse, type NextRequest } from "next/server";
import { DEMO_COOKIE, IS_DEMO, demoPass, isDemoKey } from "@/lib/demo/config";

/**
 * Private entry to the Demo Center: the owner's link carries ?key=… (or the locked page posts it).
 * A valid key sets an httpOnly cookie holding a hash and redirects to the Demo Center.
 * In production this route does not exist (404).
 */
async function enter(request: NextRequest, key: string | null) {
  if (!IS_DEMO) return new NextResponse(null, { status: 404 });
  const target = new URL("/demo", request.nextUrl.origin);
  if (!(await isDemoKey(key))) {
    const back = new URL("/", request.nextUrl.origin);
    back.searchParams.set("demo", "denied");
    return NextResponse.redirect(back, 303);
  }
  const res = NextResponse.redirect(target, 303);
  res.cookies.set(DEMO_COOKIE, (await demoPass())!, {
    httpOnly: true, secure: request.nextUrl.protocol === "https:", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30,
  });
  res.headers.set("Cache-Control", "no-store");
  res.headers.set("Referrer-Policy", "no-referrer");
  return res;
}

export async function GET(request: NextRequest) {
  return enter(request, request.nextUrl.searchParams.get("key"));
}

export async function POST(request: NextRequest) {
  const form = await request.formData().catch(() => null);
  const key = form?.get("key");
  return enter(request, typeof key === "string" ? key.trim() : null);
}
