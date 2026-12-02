"use client";
import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import type * as Leaflet from "leaflet";

export type Pin = { id: string; lat: number; lng: number; label: string; state: "free" | "busy" | "picked" | "unknown"; title: string };

/**
 * Interactive map (Leaflet + OpenStreetMap tiles). Price pins; tap a pin to open the site.
 * Loaded only in the browser. The tile provider is the only external service (no key, no cost).
 */
export function SiteMap({ pins, active, onPick, className = "", fitKey }: { pins: Pin[]; active?: string | null; onPick: (id: string) => void; className?: string; fitKey?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const layer = useRef<Leaflet.LayerGroup | null>(null);
  const L = useRef<typeof Leaflet | null>(null);
  const pick = useRef(onPick);
  pick.current = onPick;

  useEffect(() => {
    let dead = false;
    import("leaflet").then((mod) => {
      if (dead || !box.current || map.current) return;
      L.current = mod;
      const m = mod.map(box.current, { zoomControl: true, attributionControl: true, scrollWheelZoom: true }).setView([31.9, 34.9], 8);
      mod.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(m);
      layer.current = mod.layerGroup().addTo(m);
      map.current = m;
      draw(true);
    });
    return () => { dead = true; map.current?.remove(); map.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function draw(fit: boolean) {
    const mod = L.current, m = map.current, g = layer.current;
    if (!mod || !m || !g) return;
    g.clearLayers();
    for (const p of pins) {
      const cls = p.state === "picked" ? "bg-ink text-paper ring-ink" : p.state === "busy" ? "bg-mist text-ink-soft ring-line line-through" : "bg-paper text-ink ring-line";
      const icon = mod.divIcon({
        className: "",
        html: `<button type="button" aria-label="${p.title.replace(/"/g, "&quot;")}" class="tn-pin whitespace-nowrap rounded-full px-2.5 py-1 text-[13px] font-bold shadow-[0_2px_8px_rgb(0_0_0/0.18)] ring-1 ${cls} ${p.id === active ? "scale-110 bg-tunnel! text-paper! ring-tunnel!" : ""}">${p.label}</button>`,
        iconSize: undefined, iconAnchor: [28, 14],
      });
      mod.marker([p.lat, p.lng], { icon, title: p.title, keyboard: true, riseOnHover: true, zIndexOffset: p.id === active ? 1000 : p.state === "picked" ? 500 : 0 })
        .on("click", () => pick.current(p.id)).addTo(g);
    }
    if (fit && pins.length) m.fitBounds(mod.latLngBounds(pins.map((p) => [p.lat, p.lng] as [number, number])), { padding: [40, 40], maxZoom: 14 });
  }

  const lastFit = useRef<string | undefined>(undefined);
  useEffect(() => {
    const fit = fitKey !== lastFit.current;
    lastFit.current = fitKey;
    draw(fit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pins, active, fitKey]);

  useEffect(() => {
    const p = pins.find((x) => x.id === active);
    if (p && map.current) map.current.panTo([p.lat, p.lng], { animate: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  return <div ref={box} className={`z-0 overflow-hidden ${className}`} role="region" aria-label="map" data-testid="outdoor-map" />;
}
