"use client";
import { useCallback, useEffect, useState } from "react";
import type { CampaignItem } from "@/lib/domain/outdoor";

const KEY = "tunnel.outdoor.campaign.v1";
export type Draft = { name: string; items: CampaignItem[] };
const empty: Draft = { name: "", items: [] };

function read(): Draft {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? "null"); return v && Array.isArray(v.items) ? v : empty; } catch { return empty; }
}

/** The campaign being built, kept in this browser until it is sent (shared across tabs). */
export function useCampaign() {
  const [draft, setDraft] = useState<Draft>(empty);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setDraft(read()); setReady(true);
    const on = (e: StorageEvent) => { if (e.key === KEY) setDraft(read()); };
    window.addEventListener("storage", on);
    return () => window.removeEventListener("storage", on);
  }, []);
  const save = useCallback((next: Draft) => {
    setDraft(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode: keep in memory */ }
  }, []);
  const upsert = useCallback((it: CampaignItem) => save({ ...read(), items: [...read().items.filter((x) => x.site_id !== it.site_id), it] }), [save]);
  const remove = useCallback((id: string) => save({ ...read(), items: read().items.filter((x) => x.site_id !== id) }), [save]);
  const setName = useCallback((name: string) => save({ ...read(), name }), [save]);
  const clear = useCallback(() => save(empty), [save]);
  return { draft, ready, upsert, remove, setName, clear, has: (id: string) => draft.items.some((x) => x.site_id === id) };
}
