/**
 * Service regions for "near me". Vendors write service areas in their application; each region lists the
 * area labels that count as serving it. Nationwide ("ארצי") vendors serve every region.
 */
export const REGIONS = [
  { key: "north", areas: ["צפון", "נצרת", "גליל", "עמקים", "גולן", "ארצי"] },
  { key: "haifa", areas: ["חיפה", "חיפה והקריות", "קריות", "צפון", "ארצי"] },
  { key: "sharon", areas: ["שרון", "מרכז", "ארצי"] },
  { key: "center", areas: ["מרכז", "תל אביב", "גוש דן", "ארצי"] },
  { key: "jerusalem", areas: ["ירושלים", "ארצי"] },
  { key: "south", areas: ["דרום", "באר שבע", "אילת", "ארצי"] },
] as const;
export type RegionKey = (typeof REGIONS)[number]["key"];
export const AREA_COOKIE = "tunnel_area";
export const regionAreas = (key: string | undefined) => [...(REGIONS.find((r) => r.key === key)?.areas ?? [])];
export const isRegion = (key: string | undefined): key is RegionKey => REGIONS.some((r) => r.key === key);
