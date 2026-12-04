import catalog from "../../public/fonts/catalog.json";

/** Store-design fonts (self-hosted in public/fonts/<slug>/, built by scripts/fonts/build.py). Not used by TUNNEL's own UI. */
export type StoreFont = { slug: string; family: string; script: "he" | "ar" | "latin"; license: string; files: number };
export const STORE_FONTS = catalog as StoreFont[];
export const STORE_FONT_SLUGS = STORE_FONTS.map((f) => f.slug);
export const storeFont = (slug: string | null | undefined) => STORE_FONTS.find((f) => f.slug === slug) ?? null;
