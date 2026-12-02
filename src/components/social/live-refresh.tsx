"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { browserClient } from "@/lib/supabase/browser";

/**
 * Subscribes to new rows (Supabase Realtime, RLS applies) and re-renders the server page when one arrives.
 * If Realtime is unavailable the page still works: it simply refreshes on the next action.
 */
export function LiveRefresh({ table, filter }: { table: string; filter: string }) {
  const router = useRouter();
  useEffect(() => {
    const supabase = browserClient();
    const channel = supabase
      .channel(`live:${table}:${filter}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table, filter }, () => router.refresh())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [router, table, filter]);
  return null;
}
