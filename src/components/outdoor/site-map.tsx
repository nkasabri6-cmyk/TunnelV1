"use client";
import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import type * as Leaflet from "leaflet";
import Supercluster from "supercluster";

export type Pin = { id: string; lat: number; lng: number; label: string; state: "free" | "busy" | "picked" | "unknown"; title: string };
type P = { id: string; label: string; state: Pin["state"]; title: string };

/** Tile source: OpenStreetMap by default (free, attribution required). Set NEXT_PUBLIC_MAP_TILES to a licensed provider for heavy production use. */
const TILES = process.env.NEXT_PUBLIC_MAP_TILES || "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";

/**
 * Interactive map: price pins, clustered (Supercluster) so thousands of sites stay fast — only what is on screen is drawn.
 * Tap a cluster to zoom in, a pin to open the site. Leaflet is loaded only in the browser.
 */
export function SiteMap({ pins, active, onPick, className = "", fitKey }: { pins: Pin[]; active?: string | null; onPick: (id: string) => void; className?: string; fitKey?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const layer = useRef<Leaflet.LayerGroup | null>(null);
  const L = useRef<typeof Leaflet | null>(null);
  const index = useRef<Supercluster<P> | null>(null);
  const pick = useRef(onPick);
  const activeRef = useRef(active);
  pick.current = onPick;
  activeRef.current = active;

  function render() {
    const mod = L.current, m = map.current, g = layer.current, idx = index.current;
    if (!mod || !m || !g || !idx) return;
    g.clearLayers();
    const b = m.getBounds();
    const zoom = Math.round(m.getZoom());
    for (const f of idx.getClusters([b.getWest() - 0.05, b.getSouth() - 0.05, b.getEast() + 0.05, b.getNorth() + 0.05], zoom)) {
      const [lng, lat] = f.geometry.coordinates;
      const props = f.properties as P & { cluster?: boolean; cluster_id?: number; point_count?: number };
      if (props.cluster) {
        const n = props.point_count ?? 0;
        const size = n < 10 ? 38 : n < 100 ? 46 : 56;
        const icon = mod.divIcon({
          className: "",
          html: `<button type="button" aria-label="${n}" class="tn-cluster grid place-items-center rounded-full bg-ink/90 font-bold text-paper shadow-[0_4px_14px_rgb(0_0_0/0.25)] ring-4 ring-paper/80" style="width:${size}px;height:${size}px;font-size:${n < 100 ? 14 : 13}px">${n}</button>`,
          iconSize: [size, size], iconAnchor: [size / 2, size / 2],
        });
        mod.marker([lat, lng], { icon, keyboard: true }).on("click", () => {
          const z = Math.min(idx.getClusterExpansionZoom(props.cluster_id!), 17);
          m.flyTo([lat, lng], z, { duration: 0.45 });
        }).addTo(g);
        continue;
      }
      const isActive = props.id === activeRef.current;
      const cls = isActive ? "bg-tunnel text-paper ring-tunnel scale-110" : props.state === "picked" ? "bg-ink text-paper ring-ink" : props.state === "busy" ? "bg-mist text-ink-soft ring-line line-through" : "bg-paper text-ink ring-line";
      const icon = mod.divIcon({
        className: "",
        html: `<button type="button" aria-label="${props.title.replace(/"/g, "&quot;")}" class="tn-pin whitespace-nowrap rounded-full px-2.5 py-1 text-[13px] font-bold shadow-[0_2px_8px_rgb(0_0_0/0.18)] ring-1 transition-transform hover:scale-110 ${cls}">${props.label}</button>`,
        iconSize: undefined, iconAnchor: [28, 14],
      });
      mod.marker([lat, lng], { icon, title: props.title, keyboard: true, riseOnHover: true, zIndexOffset: isActive ? 1000 : props.state === "picked" ? 500 : 0 })
        .on("click", () => pick.current(props.id)).addTo(g);
    }
  }

  function load(fit: boolean) {
    const idx = new Supercluster<P>({ radius: 80, maxZoom: 16, minPoints: 2 });
    idx.load(pins.map((p) => ({ type: "Feature" as const, properties: { id: p.id, label: p.label, state: p.state, title: p.title }, geometry: { type: "Point" as const, coordinates: [p.lng, p.lat] } })));
    index.current = idx;
    const mod = L.current, m = map.current;
    if (fit && mod && m && pins.length) m.fitBounds(mod.latLngBounds(pins.map((p) => [p.lat, p.lng] as [number, number])), { padding: [40, 40], maxZoom: 14 });
    render();
  }

  useEffect(() => {
    let dead = false;
    import("leaflet").then((mod) => {
      if (dead || !box.current || map.current) return;
      L.current = mod;
      const m = mod.map(box.current, { zoomControl: true, attributionControl: true, scrollWheelZoom: true, preferCanvas: true }).setView([31.9, 34.9], 8);
      mod.tileLayer(TILES, { maxZoom: 19, attribution: "© OpenStreetMap", className: "tn-tiles" }).addTo(m);
      layer.current = mod.layerGroup().addTo(m);
      map.current = m;
      m.on("moveend zoomend", render);
      load(true);
    });
    return () => { dead = true; map.current?.remove(); map.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const lastFit = useRef<string | undefined>(undefined);
  useEffect(() => {
    const fit = fitKey !== lastFit.current;
    lastFit.current = fitKey;
    load(fit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pins, fitKey]);

  useEffect(() => {
    render();
    const p = pins.find((x) => x.id === active);
    if (p && map.current) map.current.flyTo([p.lat, p.lng], Math.max(map.current.getZoom(), 15), { duration: 0.45 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  return <div ref={box} className={`tn-map z-0 overflow-hidden ${className}`} role="region" aria-label="map" data-testid="outdoor-map" />;
}
