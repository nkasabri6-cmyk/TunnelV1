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
    const local = () => setDraft(read());
    window.addEventListener("storage", on);
    window.addEventListener("tunnel-campaign", local);
    return () => { window.removeEventListener("storage", on); window.removeEventListener("tunnel-campaign", local); };
  }, []);
  const save = useCallback((next: Draft) => {
    setDraft(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode: keep in memory */ }
    window.dispatchEvent(new Event("tunnel-campaign"));
  }, []);
  const upsert = useCallback((it: CampaignItem) => save({ ...read(), items: [...read().items.filter((x) => x.site_id !== it.site_id), it] }), [save]);
  const remove = useCallback((id: string) => save({ ...read(), items: read().items.filter((x) => x.site_id !== id) }), [save]);
  const setName = useCallback((name: string) => save({ ...read(), name }), [save]);
  const clear = useCallback(() => save(empty), [save]);
  return { draft, ready, upsert, remove, setName, clear, has: (id: string) => draft.items.some((x) => x.site_id === id) };
}

const CMP = "tunnel.outdoor.compare.v1";
/** Up to 4 sites to compare side by side (this browser). */
export function useCompare() {
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => {
    const read = () => { try { const v = JSON.parse(localStorage.getItem(CMP) ?? "[]"); setIds(Array.isArray(v) ? v.slice(0, 4) : []); } catch { setIds([]); } };
    read();
    const on = (e: StorageEvent) => { if (e.key === CMP) read(); };
    const local = () => read();
    window.addEventListener("storage", on);
    window.addEventListener("tunnel-compare", local);
    return () => { window.removeEventListener("storage", on); window.removeEventListener("tunnel-compare", local); };
  }, []);
  // every component using the hook stays in sync (same tab: custom event; other tabs: storage event)
  const save = (next: string[]) => { setIds(next); try { localStorage.setItem(CMP, JSON.stringify(next)); } catch { /* memory only */ } window.dispatchEvent(new Event("tunnel-compare")); };
  return {
    ids, has: (id: string) => ids.includes(id), full: ids.length >= 4,
    toggle: (id: string) => save(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id].slice(0, 4)),
    clear: () => save([]),
  };
}
