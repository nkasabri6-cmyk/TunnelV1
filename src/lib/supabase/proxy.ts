import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SUPABASE_KEY, SUPABASE_URL } from "./env";

/** Refreshes the auth session cookie on the outgoing response. */
export async function refreshSession(request: NextRequest, response: NextResponse) {
  const supabase = createServerClient(SUPABASE_URL, SUPABASE_KEY, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  const { data } = await supabase.auth.getUser();
  // Two-step verification: until the code is entered, every signed-in page leads to the code screen.
  if (data.user && (data.user.factors ?? []).some((f) => f.status === "verified")) {
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    const path = request.nextUrl.pathname;
    // Hebrew pages have no prefix ("as-needed")
    const m = path.match(/^\/(he|ar|en)(?=\/|$)/);
    const prefix = m && m[1] !== "he" ? `/${m[1]}` : "";
    const rest = (m ? path.slice(m[0].length) : path) || "/";
    const open = /^\/(mfa|login|logout|legal|help|suspended|demo)(\/|$)/.test(rest);
    if (aal && aal.nextLevel === "aal2" && aal.currentLevel !== "aal2" && !open) {
      const to = new URL(`${prefix}/mfa`, request.url);
      to.searchParams.set("next", rest + request.nextUrl.search);
      const r = NextResponse.redirect(to);
      response.cookies.getAll().forEach((c) => r.cookies.set(c));
      return r;
    }
  }
  return response;
}
