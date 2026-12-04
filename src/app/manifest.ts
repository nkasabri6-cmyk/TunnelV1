import type { MetadataRoute } from "next";
import { getBrand } from "@/lib/brand";

/** Installable app (PWA): home-screen icon, standalone window, app shortcuts. */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const v2 = (await getBrand()).version === "v2";
  const dir = v2 ? "/brand/v2" : "/brand/v1";
  return {
    name: "TUNNEL — Everything Marketing. One Platform.",
    short_name: "TUNNEL",
    description: "דפוס, עיצוב, צילום, שיווק ופרסום — ומערכת לניהול העסק.",
    id: "/",
    start_url: "/?source=app",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    lang: "he",
    dir: "rtl",
    background_color: v2 ? "#FFFFFF" : "#FFFFFF",
    theme_color: v2 ? "#351E28" : "#2F3AB5",
    categories: ["business", "shopping", "productivity"],
    icons: [
      { src: `${dir}/icon-192.png`, sizes: "192x192", type: "image/png", purpose: "any" },
      { src: `${dir}/icon-512.png`, sizes: "512x512", type: "image/png", purpose: "any" },
      { src: `${dir}/icon-maskable-512.png`, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "ההזמנות שלי", short_name: "הזמנות", url: "/he/orders", icons: [{ src: `${dir}/icon-192.png`, sizes: "192x192" }] },
      { name: "חיפוש", short_name: "חיפוש", url: "/he/search", icons: [{ src: `${dir}/icon-192.png`, sizes: "192x192" }] },
      { name: "העסק שלי", short_name: "העסק", url: "/he/app", icons: [{ src: `${dir}/icon-192.png`, sizes: "192x192" }] },
    ],
  };
}
