import createIntlMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { routing } from "./i18n/routing";
import { refreshSession } from "./lib/supabase/proxy";
import { DEMO_COOKIE, IS_DEMO, hasDemoPass } from "./lib/demo/config";
import { lockedPage } from "./lib/demo/locked-page";

const intl = createIntlMiddleware(routing);

export async function proxy(request: NextRequest) {
  // Demo deployment: nothing is reachable without the owner's private pass (on top of Vercel's own protection).
  if (IS_DEMO && !(await hasDemoPass(request.cookies.get(DEMO_COOKIE)?.value))) {
    return new NextResponse(lockedPage(request.nextUrl.searchParams.get("demo") === "denied"), {
      status: 401,
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" },
    });
  }
  const response = intl(request);
  if (IS_DEMO) response.headers.set("x-robots-tag", "noindex, nofollow");
  return refreshSession(request, response);
}

export const config = {
  // everything except API/auth routes, Next internals and static files
  matcher: ["/((?!api|auth|_next|_vercel|.*\\..*).*)"],
};
