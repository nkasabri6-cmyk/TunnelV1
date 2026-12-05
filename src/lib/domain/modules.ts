import type { BusinessType } from "./validation";

/**
 * Workspace navigation. Only modules that are actually built are listed here.
 * `requires` is a permission key enforced again by RLS on the server.
 */
export type ModuleKey =
  | "overview" | "clients" | "projects" | "tasks" | "documents" | "finance"
  | "orders" | "requests" | "catalog" | "team" | "sell" | "settings" | "messages" | "support" | "portfolio" | "promotions" | "outdoor" | "store" | "purchasing" | "integrations" | "social" | "operations" | "mediaKit" | "brand" | "teamChat" | "approvals" | "automations" | "rights";
export type ModuleGroup = "work" | "business" | "market" | "admin";
/** `requires`: any one of these permissions grants the module (RLS still decides what rows are visible). */
export type WorkspaceModule = { key: ModuleKey; href: string; group: ModuleGroup; requires?: string[]; types?: BusinessType[] };

/** Field-work types each business runs in Operations (M41). */
export const JOB_KINDS: Partial<Record<BusinessType, string[]>> = {
  print_house: ["production_run", "delivery", "meeting"],
  signage: ["measurement", "installation", "production_run", "delivery"],
  photographer: ["shoot", "meeting", "delivery"],
  production_company: ["shoot", "meeting", "delivery"],
  events: ["event", "meeting", "delivery"],
  promo_products: ["production_run", "delivery", "meeting"],
  outdoor_media: ["installation", "measurement", "meeting"],
  ad_agency: ["shoot", "meeting", "event"],
  content_creator: ["shoot", "meeting"],
  influencer: ["shoot", "meeting"],
};
export const OPERATIONS_TYPES = Object.keys(JOB_KINDS) as BusinessType[];
export const jobKindsFor = (types: string[]) => [...new Set([...types.flatMap((t) => JOB_KINDS[t as BusinessType] ?? []), "other"])];

export const WORKSPACE_MODULES: WorkspaceModule[] = [
  { key: "overview", href: "", group: "work" },
  { key: "tasks", href: "/tasks", group: "work" },
  { key: "messages", href: "/messages", group: "work" },
  { key: "teamChat", href: "/team-chat", group: "work" },
  { key: "projects", href: "/projects", group: "work", requires: ["projects.view", "projects.view_all", "projects.manage"] },
  { key: "social", href: "/social", group: "work", requires: ["social.view", "social.publish"] },
  { key: "operations", href: "/operations", group: "work", requires: ["projects.view", "projects.view_all", "projects.manage"], types: ["print_house", "signage", "photographer", "production_company", "events", "promo_products", "outdoor_media", "ad_agency", "content_creator", "influencer"] },
  { key: "mediaKit", href: "/media-kit", group: "market", requires: ["catalog.manage"], types: ["influencer", "content_creator"] },
  { key: "brand", href: "/brand", group: "business" },
  { key: "approvals", href: "/approvals", group: "work" },
  { key: "rights", href: "/rights", group: "business", requires: ["projects.view", "brand.manage", "social.view"] },
  { key: "clients", href: "/clients", group: "business", requires: ["clients.view"] },
  { key: "documents", href: "/documents", group: "business", requires: ["orders.view", "finance.view"] },
  { key: "finance", href: "/finance", group: "business", requires: ["finance.view"] },
  { key: "orders", href: "/orders", group: "market", requires: ["orders.view", "orders.purchase"] },
  { key: "requests", href: "/requests", group: "market", requires: ["orders.view", "orders.purchase"] },
  { key: "purchasing", href: "/purchasing", group: "business", requires: ["orders.purchase"] },
  { key: "outdoor", href: "/outdoor", group: "market", requires: ["catalog.manage", "orders.view"] },
  { key: "store", href: "/store", group: "market", requires: ["vendor.manage", "catalog.manage"] },
  { key: "catalog", href: "/catalog", group: "market", requires: ["catalog.manage"] },
  { key: "portfolio", href: "/portfolio", group: "market", requires: ["catalog.manage"] },
  { key: "promotions", href: "/promotions", group: "market", requires: ["catalog.manage"] },
  { key: "sell", href: "/sell", group: "market", requires: ["vendor.manage"] },
  { key: "team", href: "/team", group: "admin", requires: ["members.view"] },
  { key: "integrations", href: "/integrations", group: "admin", requires: ["integrations.manage"] },
  { key: "automations", href: "/automations", group: "admin", requires: ["org.manage"] },
  { key: "settings", href: "/settings", group: "admin", requires: ["org.manage"] },
  { key: "support", href: "/support", group: "admin" },
];

export const canOpen = (m: WorkspaceModule, can: (p: string) => boolean, types?: string[]) =>
  (!m.requires || m.requires.some(can)) && (!m.types || !types || m.types.some((t) => types.includes(t)));

/** Roadmap modules per business type (section 13 of the brief) — shown on the dashboard as planned, never as live. */
export const PLANNED_MODULES: Record<BusinessType, string[]> = {
  customer: ["orders", "brand", "social", "projects"],
  ad_agency: ["crm", "projects", "campaigns", "social", "finance"],
  print_house: ["printEngine", "production", "orders", "inventory", "shipping"],
  graphic_designer: ["briefs", "projects", "approvals", "crm"],
  social_manager: ["social", "approvals", "reports", "brand"],
  photographer: ["shootDays", "equipment", "deliverables", "crm"],
  production_company: ["shootDays", "equipment", "projects", "finance"],
  influencer: ["mediaKit", "collabs", "contracts", "finance"],
  signage: ["measurements", "installations", "production", "orders"],
  events: ["events", "suppliers", "projects", "finance"],
  digital_marketing: ["campaigns", "leads", "reports", "social"],
  web_studio: ["projects", "briefs", "crm", "finance"],
  promo_products: ["catalog", "orders", "inventory", "shipping"],
  copywriting: ["briefs", "projects", "crm"],
  outdoor_media: ["doohIntegrations", "contracts", "landowners"],
  content_creator: ["mediaKit", "collabs", "briefs", "finance"],
  other: ["crm", "projects", "orders"],
};

/** Planned items that now exist as real modules (hidden from the "coming" list). */
export const BUILT_PLANNED = ["crm", "projects", "finance", "leads", "orders", "catalog", "briefs", "social", "approvals", "reports", "shootDays", "equipment", "measurements", "installations", "production", "events", "inventory", "mediaKit", "campaigns", "doohIntegrations", "landowners"];
