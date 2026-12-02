import { SUPABASE_URL } from "@/lib/supabase/env";

/**
 * Image paths: "/..." are files shipped with the app (category art, demo assets);
 * anything else is an object in the public "portfolio" bucket (vendor uploads).
 */
export function mediaUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (path.startsWith("/")) return path;
  return `${SUPABASE_URL}/storage/v1/object/public/portfolio/${path}`;
}

/** Original illustration for a top-level category (falls back to the print art). */
const ART = new Set(["print", "packaging", "graphic-design", "social-media", "photography", "video-production", "digital-marketing", "influencers",
  "signage", "promo-products", "events", "web-digital", "content", "ai-creative", "strategy", "direct-marketing", "audio-music", "templates-assets", "billboards"]);
export const categoryArt = (slug: string | null | undefined) => `/art/cat/${slug && ART.has(slug) ? slug : "print"}.svg`;
