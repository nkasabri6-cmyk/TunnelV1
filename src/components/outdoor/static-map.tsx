"use client";
import dynamic from "next/dynamic";
import type { Pin } from "./site-map";
const SiteMap = dynamic(() => import("./site-map").then((m) => m.SiteMap), { ssr: false, loading: () => <div className="h-full w-full animate-pulse bg-mist" /> });
/** A read-only map of chosen sites (campaign pages, company inventory). Clicking a pin follows its link. */
export function SitesMap({ pins, links, className }: { pins: Pin[]; links?: Record<string, string>; className?: string }) {
  return <SiteMap pins={pins} onPick={(id) => { if (links?.[id]) window.location.href = links[id]; }} className={className} fitKey="static" />;
}
