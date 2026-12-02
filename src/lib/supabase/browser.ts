"use client";
import { createBrowserClient } from "@supabase/ssr";
import { SUPABASE_KEY, SUPABASE_URL } from "./env";

let client: ReturnType<typeof createBrowserClient> | undefined;
/** Browser client (session from cookies). Used only for direct uploads to a signed upload URL. */
export const browserClient = () => (client ??= createBrowserClient(SUPABASE_URL, SUPABASE_KEY));
