/** Networks the planner supports; limits are each network's caption limit (used for live counters and validation). */
export const NETWORKS = [
  { key: "instagram", limit: 2200, color: "#d6249f" },
  { key: "facebook", limit: 63206, color: "#1877f2" },
  { key: "tiktok", limit: 2200, color: "#111111" },
  { key: "linkedin", limit: 3000, color: "#0a66c2" },
  { key: "x", limit: 280, color: "#111111" },
  { key: "youtube", limit: 5000, color: "#ff0000" },
  { key: "google_business", limit: 1500, color: "#34a853" },
] as const;
export type Network = (typeof NETWORKS)[number]["key"];
export const NETWORK_KEYS = NETWORKS.map((n) => n.key) as Network[];
export const FORMATS = ["post", "reel", "story", "carousel", "video"] as const;
export const POST_STATUS = ["draft", "in_review", "changes_requested", "approved", "published", "archived"] as const;
export const textFor = (body: string, variants: Record<string, string>, n: string) => (variants[n] ?? "").trim() || body;

export const pillFor: Record<string, string> = { draft: "bg-mist text-ink-soft", in_review: "bg-sky text-cassis", changes_requested: "bg-wine-tint text-wine", approved: "bg-sauge-tint text-ink", published: "bg-ok/12 text-ok", archived: "bg-ink/6 text-ink-soft" };
